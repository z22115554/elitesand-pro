"""Kim Mel-Band RoFormer 的兩個逐元素運算。只在相容的單曲 CUDA worker 內生效。"""
from contextlib import ExitStack, contextmanager
from importlib.metadata import version
import ctypes
import logging

# 將相鄰的兩個 half 當作 32 位元資料搬運，進核心後拆成兩個數。
# 保留原來的 FP32 三角函數、乘法與加法，明確逐次捨入，禁止合成 FMA。
_ROTATE = r"""
template <typename T>
T kim_rotate(T pair, T c0, T s0, T c1, T s1) {
    unsigned int bits = __float_as_uint(pair);
    unsigned short left = bits, right = bits >> 16;
    float a, b;
    asm("cvt.f32.f16 %0, %1;" : "=f"(a) : "h"(left));
    asm("cvt.f32.f16 %0, %1;" : "=f"(b) : "h"(right));
    float x = __fadd_rn(__fmul_rn(a, c0), __fmul_rn(-b, s0));
    float y = __fadd_rn(__fmul_rn(b, c1), __fmul_rn(a, s1));
    asm("cvt.rn.f16.f32 %0, %1;" : "=h"(left) : "f"(x));
    asm("cvt.rn.f16.f32 %0, %1;" : "=h"(right) : "f"(y));
    return __uint_as_float((static_cast<unsigned int>(right) << 16) | left);
}
"""

# L2 norm 仍由原本的 PyTorch reduction 計算，只合併後面的三次讀寫。
_NORMALIZE = """
template <typename T>
T kim_normalize(T x, T denom, T gain, T scale) {
    return __fmul_rn(__fmul_rn(__fdiv_rn(x, denom), scale), gain);
}
"""


class _CheckedKernel:
    """首次使用時以原函式逐位元比對。編譯失敗或結果不合即停用該核心。"""

    def __init__(self, torch, kernel):
        self.torch = torch
        self.kernel = kernel
        self.checked = False

    def call(self, args, reference):
        if self.kernel is None:
            return None
        try:
            out = self.kernel(*args)
            if not self.checked:
                actual, expected = reference(out)
                if not self.torch.equal(actual.view(self.torch.uint8), expected.view(self.torch.uint8)):
                    raise ValueError("results differ")
                self.checked = True
            return out
        except self.torch.OutOfMemoryError:
            raise
        except (RuntimeError, ValueError, TypeError, AttributeError, AssertionError, OSError, ctypes.ArgumentError) as exc:
            if "out of memory" in str(exc).lower():
                raise
            logging.warning("Kim CUDA optimization disabled for %s (%s)",
                            getattr(self.kernel, "kernel_name", "kernel"), type(exc).__name__)
            self.kernel = None
            return None


def _load_vectors(torch, stack):
    """Use the original checked Jiterator path when a driver lacks NVRTC support."""
    import importlib.util
    import os

    if os.name != "nt" or torch.__version__.split("+")[0] != "2.6.0":
        return None
    try:
        path = os.path.join(os.path.dirname(__file__), "kim_pointwise.py")
        spec = importlib.util.spec_from_file_location("kim_pointwise", path)
        api = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(api)
        return api.Pointwise(torch, stack)
    except (ImportError, OSError, AttributeError, TypeError, RuntimeError, ValueError, ctypes.ArgumentError) as exc:
        logging.debug("Using checked Jiterator kernels for Kim (%s)", exc)
        return None


def _rotation(torch, original, kernel, vectors=None):
    native = {n: _CheckedKernel(torch, vectors.rotate) for n in (60, 1101)} if vectors else {}

    @torch.autocast("cuda", enabled=False)
    def rotate(freqs, t, start_index=0, scale=1., seq_dim=-2):
        if (kernel.kernel is not None and not torch.is_grad_enabled() and t.is_cuda
                and not t.is_neg() and t.dtype == torch.float16 and freqs.dtype == torch.float32
                and t.ndim == 4 and t.shape[-1] == 64 and t.stride(-1) == 1
                and t.storage_offset() % 2 == 0 and all(stride % 2 == 0 for stride in t.stride()[:-1])
                and freqs.shape == t.shape[-2:] and freqs.device == t.device
                and start_index == 0 and seq_dim == -2 and type(scale) in (int, float) and scale == 1):
            cos, sin = freqs.cos(), freqs.sin()
            path = native.get(t.shape[2])
            if path is not None:
                result = path.call((t, cos, sin), lambda out: (out[:1], original(freqs, t[:1])))
                if result is not None:
                    return result
            packed = t.view(torch.float32)

            def reference(out):
                return out[:1, :, :8].view(torch.float16), original(freqs[:8], t[:1, :, :8])

            result = kernel.call((packed, cos[:, ::2], sin[:, ::2], cos[:, 1::2], sin[:, 1::2]), reference)
            if result is not None:
                return result.contiguous().view(torch.float16)
        return original(freqs, t, start_index=start_index, scale=scale, seq_dim=seq_dim)
    return rotate


def _normalization(torch, original, layer, kernel, native=None, feeds_linear=False):
    def normalize(x):
        if (kernel.kernel is not None and not torch.is_grad_enabled() and x.is_cuda
                and not x.is_neg() and not layer.gamma.is_neg()
                and x.dtype == layer.gamma.dtype == torch.float32 and x.device == layer.gamma.device
                and x.ndim == 3 and x.size(-1) == 384 and x.is_contiguous()):
            denom = x.norm(2, dim=-1, keepdim=True).clamp_min(1e-12)
            # 不能先裁短 x。CUDA 會依完整形狀選擇 reduction，裁短可能改變加總順序。
            if native:
                # Only these two consumers immediately autocast to FP16. No
                # reduction, skip connection or other consumer may read this cast.
                packed = (feeds_linear and torch.is_autocast_enabled("cuda")
                          and torch.get_autocast_dtype("cuda") == torch.float16)
                args = (x, denom, layer.gamma, layer.scale, packed)
                result = native[packed].call(args, lambda out: (out, original(x).to(out.dtype)))
                if result is not None:
                    return result
            result = kernel.call((x, denom, layer.gamma), lambda out: (out, original(x)))
            if result is not None:
                return result
        return original(x)
    return normalize


@contextmanager
def direct_load():
    """Create only shapes for Kim's large linear maps, then assign matching CPU weights."""
    import torch

    try:
        from audio_separator.separator.uvr_lib_v5.roformer import mel_band_roformer as mel
    except (ImportError, AttributeError):
        yield
        return

    model = mel.MelBandRoformer
    nn = torch.nn
    if (getattr(mel, "nn", None) is not nn or "load_state_dict" in vars(model)
            or model.load_state_dict is not nn.Module.load_state_dict
            or torch.__version__.split("+")[0] != "2.6.0" or torch.version.cuda != "12.4"):
        yield
        return

    class ShapeLinear(nn.Linear):
        def reset_parameters(self):
            # There are no values to initialize on meta. The fallback below
            # still calls the real initializer after materializing on CPU.
            if not self.weight.is_meta:
                super().reset_parameters()

    class LinearShapes:
        def __getattr__(self, attr):
            return getattr(nn, attr)

        @staticmethod
        def Linear(*args, **kwargs):
            kwargs.setdefault("device", "meta")
            return ShapeLinear(*args, **kwargs)

    guard = ExitStack()

    def assign(net, state_dict, strict=True, **kwargs):
        net._kim_linear_type = ShapeLinear
        expected = net.state_dict()
        # Rebinding is safe for this one-use inference model with no optimizer.
        if (strict and "assign" not in kwargs and len(expected) == 684 and expected.keys() == state_dict.keys()
                and all(isinstance(state_dict[k], torch.Tensor) and state_dict[k].device.type == "cpu"
                        and state_dict[k].layout == p.layout == torch.strided and state_dict[k].shape == p.shape
                        and state_dict[k].stride() == p.stride() and state_dict[k].dtype == p.dtype
                        for k, p in expected.items())):
            kwargs["assign"] = True
        else:
            for layer in net.modules():
                if type(layer) is ShapeLinear and layer.weight.is_meta:
                    layer.to_empty(device="cpu")
                    layer.reset_parameters()
        result = nn.Module.load_state_dict(net, state_dict, strict=strict, **kwargs)
        if kwargs.get("assign") and type(net) is model:
            _hold_projections(torch, net, guard)
        return result

    mel.nn = LinearShapes()
    model.load_state_dict = assign
    try:
        yield
    finally:
        guard.close()
        del model.load_state_dict
        mel.nn = nn


def _monitor(torch, stack):
    """Use only this CUDA device. Never read process or stream identities."""
    import sys

    if sys.platform != "win32":
        return None
    try:
        dll = ctypes.WinDLL("nvml.dll", winmode=0x800)
        close = dll.nvmlShutdown
        if dll.nvmlInit_v2():
            return None
        stack.callback(close)
        device = ctypes.c_void_p()
        count = ctypes.c_uint()
        if dll.nvmlDeviceGetCount_v2(ctypes.byref(count)):
            return None
        if count.value == 1:
            if dll.nvmlDeviceGetHandleByIndex_v2(0, ctypes.byref(device)):
                return None
        else:
            gpu = torch.cuda.get_device_properties(torch.cuda.current_device())
            uuid = str(gpu.uuid).removeprefix("GPU-")
            if dll.nvmlDeviceGetHandleByUUID(("GPU-" + uuid).encode("ascii"), ctypes.byref(device)):
                return None
        util = (ctypes.c_uint * 2)()
        sessions, fps, latency = ctypes.c_uint(), ctypes.c_uint(), ctypes.c_uint()
        encoder = getattr(dll, "nvmlDeviceGetEncoderStats", None)
        encode_util = getattr(dll, "nvmlDeviceGetEncoderUtilization", None)

        def encoding():
            if encoder and not encoder(device, ctypes.byref(sessions), ctypes.byref(fps), ctypes.byref(latency)):
                return sessions.value > 0
            if encode_util and not encode_util(device, ctypes.byref(sessions), ctypes.byref(latency)):
                return sessions.value > 0
            return None

        def utilization():
            try:
                if not dll.nvmlDeviceGetUtilizationRates(device, ctypes.byref(util)):
                    return util[0]
            except (OSError, AttributeError, TypeError, ctypes.ArgumentError):
                pass
            return None

        def free_memory():
            mem = (ctypes.c_uint64 * 3)()  # nvmlMemory_t (total, free, used)
            try:
                if not dll.nvmlDeviceGetMemoryInfo(device, ctypes.byref(mem)) and mem[0] > 0:
                    return mem[1]
            except (OSError, AttributeError, TypeError, ctypes.ArgumentError):
                pass
            return None

        return utilization(), encoding, free_memory, utilization
    except (OSError, AttributeError, TypeError, ValueError, ctypes.ArgumentError):
        return None


def background_load():
    import torch

    with ExitStack() as stack:
        monitor = _monitor(torch, stack)
        return monitor[0] if monitor else None


def _mask_bands(net):
    masks = getattr(net, "mask_estimators", ())
    if len(masks) != 1 or type(masks[0]).__name__ != "MaskEstimator":
        return None
    bands = list(getattr(masks[0], "to_freqs", ()))
    if len(bands) == 60 and len(set(bands)) == 60:
        return bands
    return None


def _hold_projections(torch, net, guard):
    """Skip the initial bulk transfer on small GPUs. Never change checkpoint data."""
    if not _mask_bands(net):
        return
    mask = net.mask_estimators[0]
    if "_apply" in vars(mask):
        return
    try:
        dev = torch.device("cuda", torch.cuda.current_device())
    except (RuntimeError, AssertionError, AttributeError):
        return
    if not _memory_pressure(torch, dev):
        return
    params = list(mask.parameters())
    if (len(params) != 360 or sum(p.numel() for p in params) != 201465304
            or any(p.device.type != "cpu" or p.dtype != torch.float32 or not p.is_contiguous() for p in params)
            or any(True for _ in mask.buffers())):
        return
    original = mask._apply

    def postpone(fn, *args, **kwargs):
        # Only postpone Module.to(cuda) during this exact model load.
        sample = fn(torch.empty(0, dtype=torch.float32))
        if sample.device == dev and sample.dtype == torch.float32:
            return mask
        return original(fn, *args, **kwargs)

    def ensure(module, inputs):
        # If staging is unavailable (including short clips), restore the
        # ordinary device placement before the first mask computation.
        if next(module.parameters()).device.type == "cpu":
            module.to(inputs[0].device)
        handle.remove()

    handle = mask.register_forward_pre_hook(ensure)
    mask._apply = postpone
    guard.callback(delattr, mask, "_apply")


def _memory_pressure(torch, dev):
    """Current headroom after loading the network, including a per-worker limit."""
    try:
        free, total = torch.cuda.mem_get_info(dev)
    except (RuntimeError, AttributeError, TypeError, ValueError):
        return False
    try:
        budget = total * torch.cuda.memory.get_per_process_memory_fraction(dev)
        free = min(free, budget - torch.cuda.memory_reserved(dev))
    except (RuntimeError, AttributeError, TypeError, ValueError):
        pass
    # Under WDDM the CUDA budget and the board-wide free memory can
    # differ. Respect the smaller amount on the current GPU only.
    if free >= 2 * 1024 ** 3:
        with ExitStack() as stack:
            monitor = _monitor(torch, stack)
            board_free = monitor[2]() if monitor and len(monitor) > 2 else None
        if board_free is None or board_free >= 2 * 1024 ** 3:
            return False
    try:
        status = (ctypes.c_uint64 * 8)()
        status[0] = ctypes.sizeof(status)
        return bool(ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status))
                    and min(status[2], status[4]) >= 4 * 1024 ** 3)
    except (AttributeError, OSError, TypeError, ctypes.ArgumentError):
        return False


def _stage_mask(torch, net, params, stack):
    """One device buffer for the independent, sequential projection bands."""
    dev = params[0].device
    if not _memory_pressure(torch, dev):
        return params
    bands = _mask_bands(net)
    if not bands or hasattr(net, "_kim_staging"):
        return params
    linear = {id(p) for p in params}
    moving = set()
    groups = []
    total = 0
    for start in range(0, len(bands), 2):
        slots = []
        size = 0
        for band in bands[start:start + 2]:
            for p in band.parameters():
                if (id(p) not in linear or id(p) in moving
                        or (p.device != dev and p.device.type != "cpu")):
                    return params
                moving.add(id(p))
                slots.append((p, size))
                size += (p.numel() + 127) // 128 * 128
        groups.append((bands[start:start + 2], slots, total, size))
        total += size
    # Exact aligned FP16 layout of the single-target Kim checkpoint.
    if len(moving) != 360 or total != 201469184 or max(g[3] for g in groups) != 9003136:
        return params
    try:
        buffer = torch.empty(max(g[3] for g in groups), device=dev, dtype=torch.float16)
        host = torch.empty(total, dtype=torch.float16, device="cpu", pin_memory=True)
    except (RuntimeError, MemoryError):
        return params
    current = torch.cuda.current_stream(dev)
    # Make the casts on this exact GPU. Use the same stream for all data
    # movement and matrix multiplies, including reuse of the scratch buffer.
    assignments = []
    for _, slots, offset, size in groups:
        for param, pos in slots:
            view = buffer[pos:pos + param.numel()].view_as(param)
            view.copy_(param.detach().to(device=dev))
            assignments.append((param, view))
        host[offset:offset + size].copy_(buffer[:size], non_blocking=True)
    current.synchronize()

    resident = None

    def upload(offset, size):
        def before(module, args):
            nonlocal resident
            if offset == resident:
                return
            if torch.cuda.current_stream(dev) != current or torch.is_grad_enabled():
                raise RuntimeError("Kim projection execution context changed")
            buffer[:size].copy_(host[offset:offset + size], non_blocking=True)
            resident = offset
        return before

    for group, _, offset, size in groups:
        before = upload(offset, size)
        for band in group:
            stack.callback(band.register_forward_pre_hook(before).remove)
    for param, view in assignments:
        param.data = view
    # This model is disposable. The registered hooks supply the shared
    # views only within this worker's single inference context.
    torch.cuda.empty_cache()
    net._kim_staging = (total * 2, buffer.numel() * 2)
    stack.callback(delattr, net, "_kim_staging")
    return [p for p in params if id(p) not in moving]


def _compact_linear(torch, net, stack=None):
    """Inside CUDA autocast, store the same linear casts once in this single-use model."""
    if (torch.is_grad_enabled() or not torch.is_autocast_enabled("cuda")
            or torch.get_autocast_dtype("cuda") != torch.float16 or net.training):
        return False
    linear = getattr(net, "_kim_linear_type", torch.nn.Linear)
    params = [p for layer in net.modules() if type(layer) in (linear, torch.nn.Linear)
              for p in layer.parameters(recurse=False)]
    if (sum(p.numel() for p in params) != 228181048
            or not all(p.is_contiguous() and p.dtype == torch.float32 for p in params)):
        return False
    # Free the old FP32 pages between groups. A single packed allocation
    # would temporarily keep both complete copies of all weights on the GPU.
    dev = params[0].device
    if not params[0].is_cuda:
        return False
    if stack is not None:
        params = _stage_mask(torch, net, params, stack)
    if any(p.device != dev for p in params):
        return False
    group_limit = 128 * 1024 ** 2 // 2  # FP16 elements, at most 128 MiB
    try:
        if torch.cuda.mem_get_info(dev)[0] < 256 * 1024 ** 2:
            return False
    except (RuntimeError, AttributeError, TypeError, ValueError):
        return False
    sizes = [(p.numel() + 127) // 128 * 128 for p in params]
    if max(sizes) > group_limit:
        return False
    start = 0
    while start < len(params):
        stop, count = start, 0
        while stop < len(params) and count + sizes[stop] <= group_limit:
            count += sizes[stop]
            stop += 1
        try:
            pool = torch.empty(count, device=dev, dtype=torch.float16)
        except torch.OutOfMemoryError:
            # Already converted groups are the exact dtype autocast uses.
            # PyTorch can still cast the remaining linears on demand.
            return False
        offset = 0
        for i in range(start, stop):
            param = params[i]
            buf = pool[offset:offset + param.numel()].view_as(param)
            buf.copy_(param.detach())
            param.data = buf
            offset += sizes[i]
        torch.cuda.empty_cache()
        start = stop
    return True


def _prepare_workspace(torch, inputs):
    """Let the native allocator reuse contiguous space for the first Kim window."""
    import os

    if (not inputs or tuple(getattr(inputs[0], "shape", ())) != (1, 2, 485100)
            or os.environ.get("PYTORCH_CUDA_ALLOC_CONF") or os.environ.get("PYTORCH_ALLOC_CONF")):
        return
    try:
        dev = inputs[0].device
        if torch.cuda.get_allocator_backend() != "native":
            return
        # The 60 x 1101 window has overlapping 48/65/97/194 MiB tensors.
        # One reusable block avoids stranding small fragments in many pages.
        size = 744 * 1024 ** 2
        if torch.cuda.mem_get_info(dev)[0] >= size + 256 * 1024 ** 2:
            workspace = torch.empty(size, dtype=torch.uint8, device=dev)
            del workspace
    except (AttributeError, RuntimeError, TypeError, ValueError):
        # Speculative only. Let PyTorch size the actual allocations.
        return


class _LivePacing:
    """Adjust the gaps only while protected. Keep every CUDA fence in place."""

    def __init__(self, utilization, can_relax=True):
        self.utilization = utilization
        self.can_relax = can_relax
        self.reset()

    def reset(self):
        self.relaxed = self.saturated = False
        self.spare = self.hot = 0
        self.next_sample = None

    def pause_needed(self, now):
        if self.utilization is None:
            return True
        if self.next_sample is None:
            # The first sample can still reflect startup or model upload.
            self.next_sample = now + 1.0
        if now >= self.next_sample:
            self.next_sample = now + 0.6
            load = self.utilization()
            if load is None or not 0 < load <= 100:
                self.reset()
            elif load >= 98:
                # Restore the regular gaps first. Sustained saturation
                # even with those gaps calls for more time per frame.
                self.hot = 0 if self.relaxed else self.hot + 1
                self.relaxed = False
                self.spare = 0
                if self.hot >= 3:
                    self.saturated = True
            else:
                self.hot = 0
                if load <= 94:
                    self.saturated = False
                if self.can_relax and not self.relaxed:
                    self.spare = self.spare + 1 if load <= 89 else 0
                    self.relaxed = self.spare >= 3
        return not self.relaxed

    def gap(self, elapsed):
        if self.saturated:
            return min(0.015, (elapsed - 0.003) * 1.75)
        return min(0.002, (elapsed - 0.003) * 0.38)


def _live(torch, net, stack, load, check_cancelled):
    """Cap pending CUDA work under load. Same ops and shapes, no system-wide changes."""
    import time

    monitor = _monitor(torch, stack)
    encoding = monitor[1] if monitor else None
    # Only pre-upload load or an independent encoder can start pacing.
    # Inference utilization can adjust existing gaps, never enable pacing.
    busy = load is not None and load >= 45
    active = busy
    was_encoding = False
    # Never relax the gaps on already busy boards or with unknown sensors.
    usage = monitor[3] if monitor and len(monitor) > 3 else None
    pacing = _LivePacing(usage, load is not None and load < 75)
    previous = 0.0
    event = None
    first = True

    def control(_layer, _inputs):
        nonlocal event, first, active, previous, was_encoding
        if check_cancelled:
            check_cancelled()
        if first:
            first = False
            if _compact_linear(torch, net, stack):
                _prepare_workspace(torch, _inputs)
            if getattr(net, "_kim_staging", None):
                pacing.can_relax = False
        try:
            status = encoding() if encoding else False
        except (OSError, AttributeError, TypeError, ValueError, ctypes.ArgumentError):
            status = None
            pacing.reset()
        # A transient NVML failure is not a stopped encoder. Keep the
        # previous state until a successful reading confirms a change.
        current = was_encoding if status is None else bool(status)
        if current != was_encoding:
            pacing.reset()
        was_encoding = current
        active = busy or current
        if active and event is None:
            event = torch.cuda.Event(blocking=True)
        if active:
            previous = time.perf_counter()

    def fence(_layer, _inputs, _output=None):
        nonlocal previous
        if check_cancelled:
            check_cancelled()
        if active:
            event.record()
            event.synchronize()
            # Leave short submissions alone. If the GPU took longer,
            # reserve a small gap for the next foreground frame. Exclude
            # our own delay from the next measurement.
            now = time.perf_counter()
            elapsed = now - previous
            if elapsed > 0.003 and pacing.pause_needed(now):
                time.sleep(pacing.gap(elapsed))
            previous = time.perf_counter()

    stack.callback(net.register_forward_pre_hook(control).remove)
    if not monitor and not busy and not check_cancelled:
        return
    for name, layer in net.named_modules():
        if name.startswith("layers."):
            if type(layer).__name__ == "Attend":
                stack.callback(layer.register_forward_pre_hook(fence).remove)
            if not (name.endswith((".to_qkv", ".to_out", ".net.1", ".net.2", ".net.4"))
                    or type(layer).__name__ in ("Attend", "RMSNorm")):
                continue
        elif name.startswith("mask_estimators.0.to_freqs.") and name.count(".") == 3:
            if (int(name.rsplit(".", 1)[1]) + 1) % 6:
                continue
        elif type(layer).__name__ != "BandSplit":
            continue
        stack.callback(layer.register_forward_hook(fence).remove)


def _install(net, stack):
    import torch
    from torch.cuda.jiterator import _create_jit_fn

    if version("rotary-embedding-torch") != "0.6.5" or torch.version.cuda != "12.4":
        return
    if version("audio-separator") == "0.47.2":
        from audio_separator.separator.uvr_lib_v5.roformer import rotary
    else:
        from rotary_embedding_torch import rotary_embedding_torch as rotary

    vectors = _load_vectors(torch, stack)
    native = {kind: _CheckedKernel(torch, vectors.normalize) for kind in (False, True)} if vectors else None
    rotation = _CheckedKernel(torch, _create_jit_fn(_ROTATE))
    normalization = _CheckedKernel(torch, _create_jit_fn(_NORMALIZE, scale=384**0.5))
    original = rotary.apply_rotary_emb
    stack.callback(setattr, rotary, "apply_rotary_emb", original)
    rotary.apply_rotary_emb = _rotation(torch, original, rotation, vectors)
    for name, layer in net.named_modules():
        if (name.startswith("layers.") and type(layer).__name__ == "RMSNorm"
                and layer.scale == 384**0.5 and layer.gamma.shape == (384,) and "forward" not in vars(layer)):
            pre_linear = name.count(".") >= 6 and name.endswith((".0.norm", ".net.0"))
            layer.forward = _normalization(torch, layer.forward, layer, normalization, native, pre_linear)
            stack.callback(delattr, layer, "forward")


@contextmanager
def optimized(model, background=None, check_cancelled=None):
    net = getattr(model, "model_run", None)
    with ExitStack() as stack:
        if (type(net).__name__ == "MelBandRoformer" and not net.training
                and not getattr(model, "is_torch_compiled", False)):
            try:
                _install(net, stack)
                if getattr(net, "register_forward_pre_hook", None):
                    import torch
                    if (version("audio-separator") in ("0.30.2", "0.44.5", "0.47.2")
                            and torch.__version__.split("+")[0] == "2.6.0" and torch.version.cuda == "12.4"):
                        _live(torch, net, stack, background, check_cancelled)
            except (AttributeError, ImportError, OSError, TypeError, RuntimeError, ValueError, AssertionError) as exc:
                stack.close()
                if "out of memory" in str(exc).lower():
                    raise
                logging.warning("Using standard Kim model (%s)", type(exc).__name__)
        yield
