"""Optional on-device regression. Run with the Windows AI Python, no checkpoint needed."""
import importlib.util
import os
from pathlib import Path
import unittest

os.environ.setdefault("USE_PYTORCH_KERNEL_CACHE", "0")
try:
    import torch
    from rotary_embedding_torch.rotary_embedding_torch import apply_rotary_emb
    from torch.cuda.jiterator import _create_jit_fn
except ImportError:
    torch = None


@unittest.skipUnless(torch and torch.cuda.is_available() and torch.version.cuda == "12.4",
                     "requires the PyTorch CUDA 12.4 separation environment")
class KimCudaTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        path = Path(__file__).resolve().parents[1] / "ai/kim_cuda.py"
        spec = importlib.util.spec_from_file_location("kim_cuda", path)
        cls.gpu = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.gpu)

    def assert_identical(self, actual, expected):
        self.assertEqual(actual.dtype, expected.dtype)
        self.assertEqual(actual.stride(), expected.stride())
        self.assertTrue(torch.equal(actual.view(torch.uint8), expected.view(torch.uint8)))

    def test_rotary_input_bits_and_strides(self):
        kernel = self.gpu._CheckedKernel(torch, _create_jit_fn(self.gpu._ROTATE))
        rotate = self.gpu._rotation(torch, apply_rotary_emb, kernel)
        # Every finite half pattern, including both zeros, subnormals and extrema.
        bits = torch.arange(65536, dtype=torch.int32, device="cuda").short().view(torch.float16)
        finite = torch.where(bits.isfinite(), bits, 0.)
        with torch.no_grad(), torch.autocast("cuda"):
            for length in (128, 60, 1101):
                qkv = finite.repeat((length * 3 + 127) // 128)[:length * 3 * 512].reshape(1, length, 3, 8, 64)
                angles = torch.linspace(-100., 100., length * 64, device="cuda").reshape(length, 64)
                for head in (0, 1, 2):
                    x = qkv[:, :, head].transpose(1, 2)
                    self.assert_identical(rotate(angles, x), apply_rotary_emb(angles, x))
        self.assertTrue(kernel.checked)
        self.assertIsNotNone(kernel.kernel)

    def test_normalize_reuses_full_tensor_reduction(self):
        scale = 384**0.5
        kernel = self.gpu._CheckedKernel(torch, _create_jit_fn(self.gpu._NORMALIZE, scale=scale))
        layer = torch.nn.Module()
        layer.gamma = torch.linspace(-1., 1., 384, device="cuda")
        def original(x):
            return torch.nn.functional.normalize(x, dim=-1) * scale * layer.gamma
        normalize = self.gpu._normalization(torch, original, layer, kernel)
        rng = torch.Generator(device="cuda").manual_seed(876)
        with torch.no_grad(), torch.autocast("cuda"):
            for shape in ((60, 1101, 384), (1101, 60, 384), (1, 8, 384)):
                x = torch.randn(shape, generator=rng, device="cuda")
                x[0, 0].zero_()
                x[0, 1] *= 1e-16
                self.assert_identical(normalize(x), original(x))
        self.assertTrue(kernel.checked)
        self.assertIsNotNone(kernel.kernel)


if __name__ == "__main__":
    unittest.main()
