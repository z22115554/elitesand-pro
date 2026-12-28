"""Kim Mel-Band RoFormer 的兩個逐元素運算。只在相容的單曲 CUDA worker 內生效。"""
from contextlib import ExitStack, contextmanager
from importlib.metadata import version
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
        except (RuntimeError, ValueError, TypeError, AttributeError, AssertionError) as exc:
            if "out of memory" in str(exc).lower():
                raise
            logging.warning("Kim CUDA optimization disabled for %s (%s)",
                            getattr(self.kernel, "kernel_name", "kernel"), type(exc).__name__)
            self.kernel = None
            return None


def _rotation(torch, original, kernel):
    @torch.autocast("cuda", enabled=False)
    def rotate(freqs, t, start_index=0, scale=1., seq_dim=-2):
        if (kernel.kernel is not None and not torch.is_grad_enabled() and t.is_cuda
                and t.dtype == torch.float16 and freqs.dtype == torch.float32
                and t.ndim == 4 and t.shape[-1] == 64 and t.stride(-1) == 1
                and t.storage_offset() % 2 == 0 and all(stride % 2 == 0 for stride in t.stride()[:-1])
                and freqs.shape == t.shape[-2:] and freqs.device == t.device
                and start_index == 0 and seq_dim == -2 and type(scale) in (int, float) and scale == 1):
            cos, sin = freqs.cos(), freqs.sin()
            packed = t.view(torch.float32)

            def reference(out):
                return out[:1, :, :8].view(torch.float16), original(freqs[:8], t[:1, :, :8])

            result = kernel.call((packed, cos[:, ::2], sin[:, ::2], cos[:, 1::2], sin[:, 1::2]), reference)
            if result is not None:
                return result.contiguous().view(torch.float16)
        return original(freqs, t, start_index=start_index, scale=scale, seq_dim=seq_dim)
    return rotate


def _normalization(torch, original, layer, kernel):
    def normalize(x):
        if (kernel.kernel is not None and not torch.is_grad_enabled() and x.is_cuda
                and x.dtype == layer.gamma.dtype == torch.float32 and x.device == layer.gamma.device
                and x.ndim == 3 and x.size(-1) == 384 and x.is_contiguous()):
            denom = x.norm(2, dim=-1, keepdim=True).clamp_min(1e-12)
            # 不能先裁短 x。CUDA 會依完整形狀選擇 reduction，裁短可能改變加總順序。
            result = kernel.call((x, denom, layer.gamma), lambda out: (out, original(x)))
            if result is not None:
                return result
        return original(x)
    return normalize


def _install(net, stack):
    import torch
    from torch.cuda.jiterator import _create_jit_fn

    if version("rotary-embedding-torch") != "0.6.5" or torch.version.cuda != "12.4":
        return
    if version("audio-separator") == "0.47.2":
        from audio_separator.separator.uvr_lib_v5.roformer import rotary
    else:
        from rotary_embedding_torch import rotary_embedding_torch as rotary

    rotation = _CheckedKernel(torch, _create_jit_fn(_ROTATE))
    normalization = _CheckedKernel(torch, _create_jit_fn(_NORMALIZE, scale=384**0.5))
    original = rotary.apply_rotary_emb
    stack.callback(setattr, rotary, "apply_rotary_emb", original)
    rotary.apply_rotary_emb = _rotation(torch, original, rotation)
    for name, layer in net.named_modules():
        if (name.startswith("layers.") and type(layer).__name__ == "RMSNorm"
                and layer.scale == 384**0.5 and layer.gamma.shape == (384,) and "forward" not in vars(layer)):
            layer.forward = _normalization(torch, layer.forward, layer, normalization)
            stack.callback(delattr, layer, "forward")


@contextmanager
def optimized(model):
    net = getattr(model, "model_run", None)
    with ExitStack() as stack:
        if (type(net).__name__ == "MelBandRoformer" and not net.training
                and not getattr(model, "is_torch_compiled", False)):
            try:
                _install(net, stack)
            except (AttributeError, ImportError, OSError, TypeError, RuntimeError, ValueError, AssertionError) as exc:
                stack.close()
                if "out of memory" in str(exc).lower():
                    raise
                logging.warning("Using standard Kim model (%s)", type(exc).__name__)
        yield
