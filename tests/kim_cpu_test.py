"""Manual Windows AVX2 tests for the bundled PyTorch runtime. Use with -I -B."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import importlib.util
import os
import sys
import unittest
from unittest.mock import Mock, patch

os.environ["CUDA_VISIBLE_DEVICES"] = "-1"
import numpy as np
import torch

path = Path(__file__).resolve().parents[1] / "ai" / "kim_cpu.py"
spec = importlib.util.spec_from_file_location("kim_cpu", path)
cpu = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cpu)


@unittest.skipUnless(sys.platform == 'win32' and torch.__version__ == '2.6.0+cu124'
                     and torch.backends.cpu.get_cpu_capability() == 'AVX2', "Windows Kim AVX2 runtime required")
class ExactCpuTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.kernel = staticmethod(cpu._build())
        cls.gen = torch.Generator().manual_seed(28236)

    def test_only_known_runtimes_inspect_the_uncompiled_kim_model(self):
        # A supported wheel alone must not enable an unrelated architecture.
        model = Mock()
        net = type('MelBandRoformer', (), {'training': False})()
        model.model_run = net
        model.is_torch_compiled = False
        for release in ('0.30.2', '0.47.2', '0.44.5', '0.30.3', '1.0.0'):
            with self.subTest(release=release), patch.object(cpu, 'version', return_value=release), \
                    patch.object(cpu, '_build') as build:
                net.named_modules = Mock(return_value=[])
                with cpu.optimized(model, Mock()) as result:
                    self.assertEqual(result, {})
                self.assertEqual(net.named_modules.called, release in ('0.30.2', '0.47.2'))
                build.assert_not_called()
        model.is_torch_compiled = True
        net.named_modules = Mock(return_value=[])
        with patch.object(cpu, 'version', return_value='0.30.2'), cpu.optimized(model, Mock()):
            net.named_modules.assert_not_called()

    def test_backend_must_pass_every_check(self):
        self.assertTrue(cpu._matches_backend(torch, self.kernel))

        def bad(x, w, b, out):
            out.fill(0)
        self.assertFalse(cpu._matches_backend(torch, bad))

    def test_tile_rejects_invalid_layout_sizes_and_types(self):
        x = np.ones((2, 384), dtype=np.float32)
        w = np.ones((3, 384), dtype=np.float32)
        b = np.zeros(3, dtype=np.float32)
        y = np.empty((2, 3), dtype=np.float32)
        for args in ((x, w[:2], b, y), (x, w, b[:2], y), (x, w, b, y[:1]), (x, w, b, y.astype(np.float64)),
                     (x[:, ::-1], w, b, y), (x.astype(np.float64), w, b, y),
                     (x, w[:, :128].copy(), b, y), (x[:, :65].copy(), w[:, :65].copy(), b, y),
                     (x[:, :0], w[:, :0], b, y)):
            with self.assertRaises((TypeError, ValueError)):
                self.kernel(*args)

    def test_every_transformer_shape_both_roundings_and_final_partial_tile(self):
        with torch.no_grad(), torch.autocast('cpu'), ThreadPoolExecutor(3) as pool:
            for bias in (True, False):
                for width, cols in ((384, 1536), (384, 384), (512, 384), (1536, 384), (1536, 1536),
                                    (1536, 1040), (1536, 128), (1536, 152)):
                    layer = torch.nn.Linear(width, cols, bias=bias).eval()
                    status = {}
                    check = Mock()
                    run = cpu._linear(torch, layer, pool, 4, self.kernel, check, status)
                    x = torch.randn((3, 81, width), generator=self.gen)
                    x[0, 0] = -0.0
                    x[0, 1] = torch.nextafter(torch.tensor(0.), torch.tensor(1.))
                    # Non-contiguous inputs can have a different bias
                    # rounding and must always bypass the fused CPU path.
                    permuted = x.transpose(0, 1)
                    self.assertTrue(torch.equal(layer(permuted).view(torch.int16), run(permuted).view(torch.int16)))
                    self.assertEqual(status, {})
                    for inp in (x, x.bfloat16(), permuted):
                        reference = layer(inp)
                        result = run(inp)
                        self.assertEqual(status, {"threads": 4})
                        self.assertTrue(torch.equal(reference.view(torch.int16), result.view(torch.int16)))
                    check.assert_called()
            layer = torch.nn.Linear(384, 1536, bias=False).eval()
            x = torch.randn((2051, 384), generator=self.gen)
            for threads in (1, 4):
                status = {}
                run = cpu._linear(torch, layer, pool, threads, self.kernel, Mock(), status)
                self.assertTrue(torch.equal(layer(x).view(torch.int16), run(x).view(torch.int16)))
                self.assertEqual(status, {"threads": threads})

    def test_fallback_cancel_and_restoration(self):
        layer = torch.nn.Linear(384, 384).eval()
        x = torch.randn((32, 384), generator=self.gen)
        for tile in [Mock(side_effect=RuntimeError("unavailable")), lambda a, w, b, out: out.fill(0)]:
            check, status = Mock(), {}
            run = cpu._linear(torch, layer, None, 1, tile, check, status)
            with torch.no_grad():
                self.assertTrue(torch.equal(run(x), layer(x)))
                self.assertEqual(status, {})
                with torch.autocast('cpu'):
                    self.assertTrue(torch.equal(run(x), layer(x)))
                    self.assertTrue(status["failed"])
                    self.assertTrue(torch.equal(run(x), layer(x)))
                    check.side_effect = InterruptedError
                    with self.assertRaises(InterruptedError):
                        run(x)
        with patch.object(cpu, "_build") as build, cpu.optimized(None, Mock()):
            build.assert_not_called()


if __name__ == '__main__':
    unittest.main()
