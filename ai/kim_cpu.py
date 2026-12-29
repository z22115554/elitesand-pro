"""Optional CPU fallback for the tested PyTorch BF16 dot product on Windows AVX2.

The stock autocast is retained. Expand its BF16 inputs once per tile, instead
of unpacking both vectors for each dot product. Accumulate in FP32 in the
same order, with no contraction or reassociation. PyTorch casts the output.
"""
import logging
import os
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, contextmanager
from importlib.metadata import version


def _build():
    import numba
    from numba.core import types
    from numba.extending import intrinsic
    from llvmlite import ir

    if numba.config.DISABLE_JIT:
        return None

    @intrinsic
    def dot(typingctx, left, right, row, col):
        """Two dense float32 rows. Only called by tile() after the layout checks."""
        def emit(ctx, builder, signature, args):
            vector = ir.VectorType(ir.FloatType(), 8)
            index = ir.IntType(64)

            def const(v):
                return ir.Constant(index, v)

            def vector_row(number):
                arr = ctx.make_array(signature.args[number])(ctx, builder, value=args[number])
                width = builder.extract_value(arr.shape, 1)
                ptr = builder.gep(arr.data, [builder.mul(args[number + 2], width)])
                return builder.bitcast(ptr, vector.as_pointer()), width

            a, k = vector_row(0)
            b, _ = vector_row(1)
            blocks = builder.lshr(k, const(6))
            entry = builder.block
            loop = builder.append_basic_block("block")
            done = builder.append_basic_block("reduce")
            builder.branch(loop)
            builder.position_at_end(loop)
            step = builder.phi(index)
            step.add_incoming(const(0), entry)
            sums = [builder.phi(vector) for _ in range(8)]
            for value in sums:
                value.add_incoming(ir.Constant(vector, None), entry)
            base = builder.shl(step, const(3))
            values = []
            for offset, subtotal in enumerate(sums):
                pos = builder.add(base, const(offset))
                x = builder.load(builder.gep(a, [pos]), align=4)
                y = builder.load(builder.gep(b, [pos]), align=4)
                value = builder.fadd(subtotal, builder.fmul(x, y))
                subtotal.add_incoming(value, loop)
                values.append(value)
            step_next = builder.add(step, const(1))
            step.add_incoming(step_next, loop)
            builder.cbranch(builder.icmp_unsigned("<", step_next, blocks), loop, done)
            builder.position_at_end(done)
            # Pair halves of the 64 lanes down to 8, then add left to right.
            for n in (4, 2, 1):
                values = [builder.fadd(values[i], values[i + n]) for i in range(n)]
            total = builder.extract_element(values[0], const(0))
            for i in range(1, 8):
                total = builder.fadd(total, builder.extract_element(values[0], const(i)))
            return total
        return types.float32(left, right, row, col), emit

    @numba.njit(nogil=True, fastmath=False)
    def tile(x, weight, bias, result):
        if (x.shape[1] != weight.shape[1] or x.shape[1] <= 0 or x.shape[1] % 64
                or result.shape != (len(x), len(weight)) or bias.size not in (0, len(weight))
                or not x.flags.c_contiguous or not weight.flags.c_contiguous
                or x.itemsize != 4 or weight.itemsize != 4):
            raise ValueError("unsupported linear input")
        for i0 in range(0, len(x), 24):
            for j0 in range(0, len(weight), 48):
                for i in range(i0, min(i0 + 24, len(x))):
                    for j in range(j0, min(j0 + 48, len(weight))):
                        val = dot(x, weight, i, j)
                        result[i, j] = val + bias[j] if bias.size else val

    # A single compiled signature. Column slices and non-float32 arrays
    # cannot reach the vector loads as an implicit new specialization.
    f = types.Array(types.float32, 2, "C")
    tile.compile((f, f, types.Array(types.float32, 1, "C"), f))
    tile.disable_compile()
    return tile


def _matches_backend(torch, tile):
    # Backend dispatch can depend on the CPU and wheel. Check rounding at
    # each supported width before touching the model. Leave the RNG alone.
    import numpy as np
    gen = torch.Generator(device='cpu').manual_seed(720164)
    for k in (384, 512, 1536):
        def sample(*shape):
            return torch.randn(shape, generator=gen, device='cpu', dtype=torch.float32).bfloat16()
        x = sample(128, k)
        w = sample(256, k)
        bias = sample(256)
        result = torch.empty((128, 256), dtype=torch.float32)
        for b in (None, bias):
            tile(x.float().numpy(), w.float().numpy(),
                 b.float().numpy() if b is not None else np.empty(0, dtype=np.float32), result.numpy())
            expected = torch.nn.functional.linear(x, w, b)
            if not torch.equal(expected.view(torch.int16), result.bfloat16().view(torch.int16)):
                return False
    return True


def _linear(torch, layer, pool, threads, tile, check_cancelled, status):
    import numpy as np
    original = layer.forward
    checked = False

    def forward(x):
        nonlocal checked
        check_cancelled()
        # A strided 3D input can issue a separate bias add after the
        # bfloat16 matmul. Never flatten it into a fused addmm operation.
        if (status.get("failed") or not x.is_contiguous() or torch.is_grad_enabled() or not torch.is_autocast_enabled("cpu")
                or torch.get_autocast_dtype("cpu") != torch.bfloat16
                or x.dtype not in (torch.float32, torch.bfloat16) or x.device.type != 'cpu'
                or x.ndim not in (2, 3) or x.shape[-1] != layer.in_features or not x.numel()):
            return original(x)
        try:
            weight = layer.weight.detach().bfloat16().float().contiguous().numpy()
            bias = (layer.bias.detach().bfloat16().float().contiguous().numpy() if layer.bias is not None
                    else np.empty(0, dtype=np.float32))
            batch = x.reshape(-1, layer.in_features)
            output = torch.empty((len(batch), len(weight)), dtype=torch.bfloat16)
            # Limit temporary full-precision storage even on a full window.
            for pos in range(0, len(batch), 2048):
                check_cancelled()
                rows = batch[pos:pos + 2048].bfloat16().float().contiguous().numpy()
                tmp = torch.empty((len(rows), len(weight)), dtype=torch.float32)
                result = tmp.numpy()
                step = (len(rows) + threads - 1) // threads
                pending = [pool.submit(tile, rows[i:i + step], weight, bias, result[i:i + step])
                           for i in range(step, len(rows), step)]
                tile(rows[:step], weight, bias, result[:step])
                for future in pending:
                    future.result()
                output[pos:pos + len(rows)].copy_(tmp)
            if not checked:
                # Also validate each actual layer. A single mismatch turns
                # off the optimization for the rest of this worker.
                reference = original(batch[:8])
                if not torch.equal(reference.view(torch.int16), output[:8].view(torch.int16)):
                    raise ValueError("nonmatching CPU backend")
                checked = True
            status["threads"] = threads
            return output.view(*x.shape[:-1], layer.out_features)
        except Exception as exc:
            check_cancelled()
            status["failed"] = True
            logging.info("Using default CPU linear (%s)", type(exc).__name__)
        return original(x)
    return forward


@contextmanager
def optimized(model, check_cancelled):
    """Use for one known, uncompiled Kim network in a dedicated worker only."""
    import torch
    net = getattr(model, 'model_run', None)
    status = {}
    with ExitStack() as stack:
        try:
            if (type(net).__name__ == "MelBandRoformer" and not net.training
                    and not getattr(model, "is_torch_compiled", False)
                    and torch.__version__ == "2.6.0+cu124" and torch.backends.cpu.get_cpu_capability() == "AVX2"
                    and version('audio-separator') in ('0.30.2', '0.47.2')
                    and torch.get_default_device().type == 'cpu'):
                linears = [layer for key, layer in net.named_modules()
                           if key.startswith(('layers.', 'mask_estimators.0.to_freqs.'))
                           and type(layer) is torch.nn.Linear and 'forward' not in vars(layer)
                           and layer.in_features in (384, 512, 1536) and 128 <= layer.out_features <= 1536
                           and all(p.device.type == 'cpu' and p.is_contiguous() and p.dtype == torch.float32
                                   for p in layer.parameters(recurse=False))]
                if len(linears) == 200 and sum(layer.weight.numel() for layer in linears) == 222105600:
                    tile = _build()
                    if tile and _matches_backend(torch, tile):
                        # The calling thread also computes, so at most a third of
                        # logical CPUs (four total at most) handle the heavy dots.
                        threads = min(4, torch.get_num_threads(), max(1, (os.cpu_count() or 1) // 3))
                        pool = stack.enter_context(ThreadPoolExecutor(threads - 1)) if threads > 1 else None
                        for layer in linears:
                            layer.forward = _linear(torch, layer, pool, threads, tile, check_cancelled, status)
                            stack.callback(delattr, layer, "forward")
        except Exception as exc:
            stack.close()
            logging.info("Using default CPU inference (%s)", type(exc).__name__)
        yield status
