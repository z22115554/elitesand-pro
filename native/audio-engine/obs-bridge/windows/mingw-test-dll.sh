#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
# 實驗：從 Linux 以 MinGW-w64 交叉編譯 Windows 版 OBS 外掛 DLL（未經實機驗證，只供測試）。
# 正式的 Windows 版請用 build-windows.cmd（MSVC＋OBS 官方外掛範本），見 BUILD-WINDOWS.txt。
#
# 做法：用 Linux 的 libobs 開發檔（標頭，例如 Ubuntu 的 libobs-dev 30.2.3）編譯，
# 依外掛實際用到的 libobs 函式產生 obs.dll 的匯入程式庫（dlltool），C++ 執行階段全部靜態連結。
# 用法：mingw-test-dll.sh <Linux 版外掛 .so（用來列出用到的 libobs 函式）> <輸出資料夾>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bridge="$(cd "$here/.." && pwd)"
so="$1"
out="$2"
inc="${OBS_INCLUDE:-/usr/include/obs}"
cxx=x86_64-w64-mingw32-g++-posix
cc=x86_64-w64-mingw32-gcc-posix
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$out"
# 1. 匯入程式庫：只列外掛用到、且屬於 libobs 的符號
{
  echo "LIBRARY obs.dll"
  echo "EXPORTS"
  nm -D --undefined-only "$so" | awk '{print $2}' | grep -v '@' |
    grep -E '^(obs_|os_|blog|calldata_|signal_handler_|audio_output_|text_lookup_|bfree|bmalloc|bstrdup)' | sort -u
} > "$work/obs.def"
x86_64-w64-mingw32-dlltool -d "$work/obs.def" -l "$work/libobs.dll.a" -D obs.dll
# 2. plugin-support.c（範本的 .in，填入名稱與版本）
name=elitesand-vocal-bridge
ver=$(sed -n 's/.*"version": "\(.*\)".*/\1/p' "$bridge/plugin/buildspec.json" | tail -1)
sed -e "s/@CMAKE_PROJECT_NAME@/$name/" -e "s/@CMAKE_PROJECT_VERSION@/$ver/" "$bridge/plugin/src/plugin-support.c.in" > "$work/plugin-support.c"
flags=(-O2 -DNDEBUG -D_WIN32_WINNT=0x0A00 -I"$inc" -I"$bridge" -I"$bridge/plugin/src")
$cc "${flags[@]}" -c "$work/plugin-support.c" -o "$work/plugin-support.o"
objs=("$work/plugin-support.o")
for f in plugin/src/plugin-main.cpp plugin/src/vocal-bridge-source.cpp transport/bridge_transport.cpp \
         transport/shm_region_win32.cpp core/failover_mixer.cpp core/raw_ring.cpp; do
  o="$work/$(basename "$f").o"
  $cxx -std=c++17 "${flags[@]}" -c "$bridge/$f" -o "$o"
  objs+=("$o")
done
# 3. 匯出表：OBS 會找的 obs_module_*（MinGW 下 libobs 標頭的 EXPORT 不是 dllexport，所以用 .def 明確列出）
{
  echo "EXPORTS"
  nm -D --defined-only "$so" | awk '{print $3}' | grep -E '^obs_(module_|current_module)' | sort -u
} > "$work/exports.def"
$cxx -shared -o "$out/$name.dll" "${objs[@]}" "$work/exports.def" "$work/libobs.dll.a" \
  -static -static-libgcc -static-libstdc++ -Wl,--no-undefined
x86_64-w64-mingw32-strip --strip-unneeded "$out/$name.dll"
x86_64-w64-mingw32-objdump -p "$out/$name.dll" | sed -n 's/^\s*DLL Name: //p' > "$out/$name.dll.imports.txt"
x86_64-w64-mingw32-objdump -p "$out/$name.dll" | sed -n '/\[Ordinal\/Name Pointer\] Table/,/^$/p' > "$out/$name.dll.exports.txt"
( cd "$out" && sha256sum "$name.dll" > "$name.dll.sha256.txt" )
echo "built $out/$name.dll (UNVERIFIED test build); imports:"; cat "$out/$name.dll.imports.txt"
