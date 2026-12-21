#!/usr/bin/env bash
# SPDX-License-Identifier: MPL-2.0
# 交叉編譯 Windows x64 的引擎與真機測試工具（靜態連結執行階段，使用者不用另外安裝東西）。
# 用法：native/audio-engine/engine/scripts/build-windows-mingw.sh [建置資料夾] [輸出資料夾]
# 需要：cmake、ninja（或 make）、g++-mingw-w64-x86-64-posix。這個方式不驗證 MSVC。
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
src="$(cd "$here/../.." && pwd)"
build="${1:-$src/../../build/vocal-engine-win64}"
out="${2:-$build/out}"
gen=()
command -v ninja >/dev/null && gen=(-G Ninja)
cmake -S "$src" -B "$build" "${gen[@]}" -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_TOOLCHAIN_FILE="$here/mingw-w64-x86_64.cmake" -DBUILD_TESTING=OFF
cmake --build "$build" --target elitesand-vocal-engine elitesand-vocal-check
mkdir -p "$out"
cp "$build/engine/elitesand-vocal-engine.exe" "$build/engine/elitesand-vocal-check.exe" "$out/"
x86_64-w64-mingw32-strip "$out/"*.exe
cp "$src/engine/manual/CHECK-TOOL-GUIDE.txt" "$src/engine/manual/FALLBACK-PROCEDURE.txt" "$out/"
( cd "$out" && sha256sum *.exe > SHA256SUMS.txt )
echo "Windows binaries in: $out"
cat "$out/SHA256SUMS.txt"
