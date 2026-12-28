"""Run with python -B tests/compact_ai_runtime_test.py. Never touches an installed runtime."""
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location(
    "compact_ai_runtime", Path(__file__).resolve().parents[1] / "tools/compact-ai-runtime.py")
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)


@unittest.skipUnless(sys.platform == "win32" and sys.version_info >= (3, 11), "Windows Python 3.11+")
class CompactRuntimeTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.lib = self.root / "Lib/site-packages/torch/lib"
        self.lib.mkdir(parents=True)
        self.manifest = self.root / ".elitesand-compact.json"
        for name in ("python.exe", "python311._pth"):
            (self.root / name).touch()
        self.dll = self.lib / "torch_cuda.dll"
        self.dll.write_bytes(b"A" * tool.MIB)

    def test_only_regular_files_in_torch_lib(self):
        (self.lib / "small.lib").touch()
        (self.lib / "large.bin").write_bytes(self.dll.read_bytes())
        shared = self.lib / "shared.dll"
        shared.write_bytes(self.dll.read_bytes())
        os.link(shared, self.root / "alias.dll")
        self.assertEqual(tool.candidates(self.root, None), {self.dll.name: self.dll})
        (self.root / tool.MODEL).write_bytes(b"different model")
        with self.assertRaises(ValueError):
            tool.candidates(self.root, self.root)

    def test_manifest_only_restores_unchanged_files_we_compressed(self):
        prior = self.lib / "prior.lib"
        prior.write_bytes(self.dll.read_bytes())
        files = tool.candidates(self.root, None)
        compressed = {prior}

        def compact(path, undo, maximum):
            self.assertTrue(self.manifest.exists())
            (compressed.remove if undo else compressed.add)(path)

        with patch.object(tool, "compact", compact), patch.object(
                tool, "physical_size", lambda p: 1024 if p in compressed else p.stat().st_size):
            tool.change(files, self.manifest, False)
            self.assertEqual(set(json.loads(self.manifest.read_text())), {self.dll.name})
            with self.assertRaises(ValueError):
                tool.change(files, self.manifest, False)
            self.dll.write_bytes(b"B" * tool.MIB)
            with self.assertRaises(ValueError):
                tool.change(files, self.manifest, True)
            self.assertEqual(compressed, {prior, self.dll})
            self.dll.write_bytes(b"A" * tool.MIB)
            tool.change(files, self.manifest, True)
            self.assertEqual(compressed, {prior})
            self.assertFalse(self.manifest.exists())


if __name__ == "__main__":
    unittest.main()
