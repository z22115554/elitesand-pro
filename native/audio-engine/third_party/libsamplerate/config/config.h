/* SPDX-License-Identifier: MPL-2.0 */
/* Elitesand 自己寫的 config.h：取代 libsamplerate 以 CMake／autotools 產生的設定檔，
   讓上游的 .c 檔可以直接由我們的 CMake 編譯（MSVC、MinGW、GCC、Clang 皆同）。
   只開 SINC_FASTEST 與 SINC_MEDIUM（SINC_BEST 的係數表約 10 MB 原始碼，不需要）。 */
#ifndef ES_LIBSAMPLERATE_CONFIG_H
#define ES_LIBSAMPLERATE_CONFIG_H
#define PACKAGE "libsamplerate"
#define VERSION "0.2.2"
#define CPU_CLIPS_NEGATIVE 0
#define CPU_CLIPS_POSITIVE 0
#define HAVE_STDBOOL_H 1
#define HAVE_STDINT_H 1
#define ENABLE_SINC_FAST_CONVERTER 1
#define ENABLE_SINC_MEDIUM_CONVERTER 1
#endif
