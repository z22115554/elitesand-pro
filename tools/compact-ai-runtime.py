"""Windows 離線維護工具。關閉聲嶼後執行，預設只顯示檔案大小。

python tools/compact-ai-runtime.py <ai-runtime/python> [--model-dir <ai-models>] [--apply [--max] | --undo]
還原時使用原本的目錄。只處理本工具記錄、內容未改變的檔案。
"""
import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys

MODEL = "vocals_mel_band_roformer.ckpt"
MODEL_HASH = "87201f4d31afb5bc79993230fc49446918425574db48c01c405e44f365c7559e"
MIB = 1024**2


def physical_size(path):
    high = ctypes.c_ulong()
    low = ctypes.windll.kernel32.GetCompressedFileSizeW(str(path), ctypes.byref(high)) & 0xFFFFFFFF
    if low == 0xFFFFFFFF:
        raise ctypes.WinError()
    return (high.value << 32) | low


def digest(path):
    with path.open("rb") as src:
        return hashlib.file_digest(src, "sha256").hexdigest()


def regular_file(path):
    info = path.lstat()
    return (stat.S_ISREG(info.st_mode) and info.st_nlink == 1
            and not (getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)
            and path.resolve(strict=True) == path.absolute())


def candidates(python_dir, model_dir):
    lib = python_dir / "Lib/site-packages/torch/lib"
    if not all((python_dir / name).is_file() for name in ("python.exe", "python311._pth")) or not lib.is_dir():
        raise ValueError("找不到內嵌 Python 3.11 或 PyTorch")
    if lib.resolve() != lib.absolute():
        raise ValueError("不處理透過連結指定的執行環境")
    files = {p.name: p for p in sorted(lib.iterdir()) if p.suffix.lower() in (".lib", ".dll")
             and regular_file(p) and p.stat().st_size >= MIB}
    if model_dir is not None:
        model = model_dir / MODEL
        if not regular_file(model) or digest(model) != MODEL_HASH:
            raise ValueError("模型不符合目前版本，維持原狀")
        files[MODEL] = model
    return files


def compact(path, undo, maximum):
    # 不修改目錄預設值。每次只將一個明確路徑交給 Windows。
    exe = Path(os.environ["SystemRoot"]) / "System32/compact.exe"
    algorithm = "LZX" if maximum or path.suffix.lower() == ".lib" else "XPRESS16K"
    flags = ["/U", "/EXE"] if undo else ["/C", "/EXE:" + algorithm]
    subprocess.run([str(exe), "/Q", *flags, str(path)], check=True, stdout=subprocess.DEVNULL)


def change(files, manifest, undo, maximum=False):
    if undo:
        if not regular_file(manifest):
            raise ValueError("找不到可用的還原紀錄")
        expected = json.loads(manifest.read_text("utf-8"))
        if not isinstance(expected, dict) or not expected:
            raise ValueError("無效的還原紀錄")
        # 只從本次掃描的名單選擇，不直接把紀錄中的檔名當成路徑。
        for name, checksum in expected.items():
            if name not in files or digest(files[name]) != checksum:
                raise ValueError(f"{name} 已變動或找不到，請確認版本及模型目錄")
        for drive in {files[name].anchor for name in expected}:
            extra = sum(p.stat().st_size - physical_size(p) for n, p in files.items()
                        if n in expected and p.anchor == drive)
            if shutil.disk_usage(drive).free < extra + 64 * MIB:
                raise ValueError(f"{drive} 還原空間不足")
    else:
        if manifest.exists():
            raise ValueError("已有壓縮紀錄，請先用 --undo 還原")
        expected = {n: digest(p) for n, p in files.items() if physical_size(p) == p.stat().st_size}
        if not expected:
            return
        # 先寫紀錄，讓中斷或空間不足時也能還原已完成的部分。
        with manifest.open("x", encoding="utf-8") as out:
            json.dump(expected, out, indent=2)
    for name, checksum in expected.items():
        path = files[name]
        if not regular_file(path):
            raise ValueError(f"{name} 已變動，停止作業")
        if not undo or physical_size(path) < path.stat().st_size:
            compact(path, undo, maximum)
        if digest(path) != checksum:
            raise ValueError(f"{name} 內容驗證失敗")
        if undo and physical_size(path) < path.stat().st_size:
            raise ValueError(f"{name} 尚未還原")
    if undo:
        manifest.unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("python_dir", type=Path)
    parser.add_argument("--model-dir", type=Path)
    parser.add_argument("--max", action="store_true", help="也對 DLL 及模型使用較慢的 LZX")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--apply", action="store_true", help="套用 Windows 無損壓縮")
    mode.add_argument("--undo", action="store_true", help="還原上次壓縮的檔案")
    args = parser.parse_args()
    if args.max and not args.apply:
        parser.error("--max 需搭配 --apply")
    if sys.platform != "win32" or sys.version_info < (3, 11):
        parser.error("僅支援 Windows NTFS 與 Python 3.11 以上")
    try:
        files = candidates(args.python_dir.absolute(), args.model_dir.absolute() if args.model_dir else None)
        before = sum(map(physical_size, files.values()))
        if args.apply or args.undo:
            change(files, args.python_dir / ".elitesand-compact.json", args.undo, args.max)
        after = sum(map(physical_size, files.values()))
        print(f"符合條件 {len(files)} 個檔案，共 {sum(p.stat().st_size for p in files.values()):,} 位元組")
        print(f"磁碟用量 {before:,} → {after:,} 位元組")
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
