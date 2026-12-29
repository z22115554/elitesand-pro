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

    def test_shape_only_linear_load_and_materialized_fallback(self):
        from types import SimpleNamespace
        from unittest.mock import patch
        import sys

        if torch.__version__.split("+")[0] != "2.6.0":
            self.skipTest("direct checkpoint assignment is version gated")
        nn = torch.nn

        class Net(nn.Module):
            def __init__(self, count):
                super().__init__()
                self.layers = nn.ModuleList(mel.nn.Linear(1, 1) for _ in range(count))

        # Keep the real torch loader. Only stand in for the much larger model.
        mel = SimpleNamespace(nn=nn, MelBandRoformer=Net)
        root = SimpleNamespace(mel_band_roformer=mel)
        weights = Net(342).state_dict()
        reset = nn.Linear.reset_parameters
        with patch.dict(sys.modules, {"audio_separator.separator.uvr_lib_v5.roformer": root}):
            with self.gpu.direct_load(), patch.object(nn.Linear, "reset_parameters",
                                                       autospec=True, side_effect=reset) as init:
                net = Net(342)
                self.assertTrue(all(p.is_meta for p in net.parameters()))
                net.load_state_dict(weights)
                init.assert_not_called()
                self.assertIs(type(net.layers[0]), net._kim_linear_type)
                for name, param in net.named_parameters():
                    self.assertFalse(param.is_meta)
                    self.assertEqual(param.data_ptr(), weights[name].data_ptr())
                other = Net(1)
                other.load_state_dict({"layers.0.bias": torch.ones(1)}, strict=False)
                init.assert_called_once_with(other.layers[0])
                self.assertTrue(torch.isfinite(other.layers[0].weight).all())
                self.assertEqual(other.layers[0].bias.item(), 1)
            self.assertIs(mel.nn, nn)
            self.assertNotIn("load_state_dict", vars(Net))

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

    @unittest.skipUnless(os.name == "nt", "uses the Windows NVRTC provided by PyTorch")
    def test_native_points_match_every_value_in_both_layouts(self):
        from contextlib import ExitStack
        scale = 384**0.5
        rng = torch.Generator(device="cuda").manual_seed(195)
        with ExitStack() as stack, torch.no_grad(), torch.autocast("cuda"):
            # The production model already owns CUDA tensors by this point.
            # Establish the same current context before loading a driver module.
            gain = torch.linspace(-1., 1., 384, device="cuda")
            vectors = self.gpu._load_vectors(torch, stack)
            self.assertIsNotNone(vectors)
            bits = torch.arange(65536, dtype=torch.int32, device="cuda").short().view(torch.float16)
            finite = torch.where(bits.isfinite(), bits, 0.)
            for batch, length in ((60, 1101), (1101, 60)):
                count = batch * length * 3 * 512
                qkv = finite.repeat((count + 65535) // 65536)[:count].view(batch, length, 3, 8, 64)
                angles = torch.linspace(-100., 100., length * 64, device="cuda").view(length, 64)
                for part in (0, 1):
                    q = qkv[:, :, part].transpose(1, 2)
                    actual = vectors.rotate(q, angles.cos(), angles.sin())
                    # Purely elementwise, so compare every row without a full-size
                    # reference allocation competing with OBS.
                    for i in range(0, batch, 32):
                        expected = apply_rotary_emb(angles, q[i:i + 32]).contiguous()
                        self.assert_identical(actual[i:i + 32], expected)
                with self.assertRaises(ValueError):
                    vectors.rotate(q[:1], angles.cos(), angles.sin())
                del q, qkv, actual
                x = torch.randn((batch, length, 384), generator=rng, device="cuda")
                x[0, 0].zero_()
                x[0, 1] *= 1e-16
                d = x.norm(2, dim=-1, keepdim=True).clamp_min(1e-12)
                ref = torch.nn.functional.normalize(x, dim=-1) * scale * gain
                self.assert_identical(vectors.normalize(x, d, gain, scale, False), ref)
                self.assert_identical(vectors.normalize(x, d, gain, scale, True), ref.half())
                with self.assertRaises(ValueError):
                    vectors.normalize(x, d[:1], gain, scale, False)
                del x, d, ref


if __name__ == "__main__":
    unittest.main()
