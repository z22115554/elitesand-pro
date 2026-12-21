#!/usr/bin/env bash
# SPDX-License-Identifier: MPL-2.0
# 在 Linux 上重跑 L1 人聲引擎的全部驗證：Release、ASan＋UBSan、TSan、Node 客戶端。
# 用法：native/audio-engine/engine/scripts/verify-linux.sh [工作資料夾]
# 環境變數：ES_SOAK_HOURS（預設 1）、ES_FAULT_RUNS（預設 100）、KEEP_BUILD=1（保留建置產物）
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
src="$(cd "$here/../.." && pwd)"
work="${1:-$(mktemp -d)}"
gen=()
command -v ninja >/dev/null && gen=(-G Ninja)
echo "== Release =="
cmake -S "$src" -B "$work/rel" "${gen[@]}" -DCMAKE_BUILD_TYPE=Release >/dev/null
cmake --build "$work/rel"
ctest --test-dir "$work/rel" --output-on-failure
echo "== ASan + UBSan（浸泡縮短為 0.25 h、故障注入 30 次）=="
cmake -S "$src" -B "$work/asan" "${gen[@]}" -DCMAKE_BUILD_TYPE=RelWithDebInfo -DES_SANITIZE=address \
  "-DCMAKE_CXX_FLAGS=-fsanitize=address,undefined -fno-sanitize-recover=undefined -fno-omit-frame-pointer" \
  "-DCMAKE_EXE_LINKER_FLAGS=-fsanitize=address,undefined" >/dev/null
cmake --build "$work/asan"
ES_SOAK_HOURS=0.25 ES_FAULT_RUNS=30 ctest --test-dir "$work/asan" --output-on-failure
echo "== TSan（執行緒壓力、故障注入、核心）=="
cmake -S "$src" -B "$work/tsan" "${gen[@]}" -DCMAKE_BUILD_TYPE=RelWithDebInfo -DES_SANITIZE=thread \
  "-DCMAKE_CXX_FLAGS=-fsanitize=thread" "-DCMAKE_EXE_LINKER_FLAGS=-fsanitize=thread" >/dev/null
cmake --build "$work/tsan" --target es-engine-thread-stress es-engine-fault-injection es-engine-core-tests
export TSAN_OPTIONS="halt_on_error=1"
"$work/tsan/engine/tests/es-engine-thread-stress"
ES_FAULT_RUNS=10 "$work/tsan/engine/tests/es-engine-fault-injection"
"$work/tsan/engine/tests/es-engine-core-tests"
echo "== Node 客戶端（模擬後端）=="
ES_VOCAL_ENGINE="$work/rel/engine/elitesand-vocal-engine" node --test "$src/client/test/vocal-engine-client.test.js"
echo "== miniaudio null 後端冒煙 =="
( cd "$work" && "$work/rel/engine/elitesand-vocal-check" --null --auto --seconds 5 | tail -3 && rm -f vocal-check-report-*.txt )
echo "ALL OK"
if [ "${KEEP_BUILD:-0}" != "1" ]; then rm -rf "$work/rel" "$work/asan" "$work/tsan"; fi
