# SPDX-License-Identifier: MPL-2.0
# Query the actual CLI without opening a physical microphone or a bridge writer.
set(input "${CMAKE_CURRENT_BINARY_DIR}/bridge-layout-input.jsonl")
file(WRITE "${input}" "{\"v\":1,\"id\":1,\"cmd\":\"list_devices\"}\n{\"v\":1,\"id\":2,\"cmd\":\"shutdown\"}\n")
function(check_layout channels)
  execute_process(COMMAND "${ENGINE}" --settings none --backend sim --output obs-bridge
                  --bridge-channel layout-check ${ARGN}
                  INPUT_FILE "${input}" OUTPUT_VARIABLE output RESULT_VARIABLE result TIMEOUT 10)
  if(NOT result EQUAL 0 OR NOT output MATCHES "\"id\":\"obs-bridge:layout-check\"[^}]*\"sharedChannels\":${channels}")
    message(FATAL_ERROR "Expected ${channels} output channels, exit ${result}\n${output}")
  endif()
endfunction()
check_layout(1)
check_layout(2 --bridge-stereo)
