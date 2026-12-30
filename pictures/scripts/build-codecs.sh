#!/usr/bin/env bash
# Builds the files in ./codecs from their sources. By hand, and never while installing: bash pictures/scripts/build-codecs.sh [folder]
#
# It needs emcc 7.0.5 in the PATH (https://emscripten.org/docs/getting_started/downloads.html), CMake, make, and Node 22 or later. Without a folder it
# works in a temporary one. A folder that has the archives already is not filled again. It takes a few minutes.
set -euo pipefail

EMSCRIPTEN=7.0.5
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="${1:-$(mktemp -d)}"
mkdir -p "$WORK"
WORK="$(cd "$WORK" && pwd)"
OBJ="$WORK/obj"
JOBS="${JOBS:-4}"

emcc --version | head -1 | grep -qF " $EMSCRIPTEN " || { echo "This needs emcc $EMSCRIPTEN. Another version makes other files." >&2; exit 1; }

sum_of() { shasum -a 256 "$1" | cut -d' ' -f1; }
# The same for an archive whose dates are those of its download: the sum of the names and the sums of everything in it.
sum_of_files() { (cd "$1" && find . -type f | LC_ALL=C sort | while IFS= read -r file; do shasum -a 256 "$file"; done | shasum -a 256 | cut -d' ' -f1); }
check() { [ "$2" = "$3" ] || { echo "$1 is not what it was: $2 instead of $3" >&2; exit 1; }; }

# take <name> <how many folders to leave out> <address>
take() {
  [ -f "$WORK/$1.tar.gz" ] || curl --fail --location --silent --show-error --proto '=https' --output "$WORK/$1.tar.gz" "$3"
  rm -rf "${WORK:?}/$1"
  mkdir "$WORK/$1"
}
unpack() { tar -xzf "$WORK/$1.tar.gz" -C "$WORK/$1" --strip-components="$2"; }

take libwebp 1 https://github.com/webmproject/libwebp/archive/refs/tags/v1.6.0.tar.gz
check libwebp "$(sum_of "$WORK/libwebp.tar.gz")" 93a852c2b3efafee3723efd4636de855b46f9fe1efddd607e1f42f60fc8f2136
unpack libwebp 1
take mozjpeg 1 https://github.com/mozilla/mozjpeg/archive/refs/tags/v4.1.5.tar.gz
check mozjpeg "$(sum_of "$WORK/mozjpeg.tar.gz")" 9fcbb7171f6ac383f5b391175d6fb3acde5e64c4c4727274eade84ed0998fcc1
unpack mozjpeg 1
take libavif 1 https://github.com/AOMediaCodec/libavif/archive/refs/tags/v1.4.2.tar.gz
check libavif "$(sum_of "$WORK/libavif.tar.gz")" 2b645287340ba5a631d268b551dc2d72bd73ac33335962dd36dcdb6d8366921d
unpack libavif 1
# This server makes the archive anew for everybody, so the archive itself has no fixed sum.
take libaom 0 https://aomedia.googlesource.com/aom/+archive/refs/tags/v3.15.3.tar.gz
unpack libaom 0
check libaom "$(sum_of_files "$WORK/libaom")" 68ff141042f8a0ddd365339fa0a8f1fb90c435c978f835cc82d48cdca4f707d0

SIMD="-flto -msimd128"
emcmake cmake -S "$WORK/libwebp" -B "$OBJ/webp" -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_FLAGS="$SIMD -msse4.1 -DWEBP_HAVE_SSE2 -DWEBP_HAVE_SSE41" \
  -DWEBP_ENABLE_SIMD=1 -DWEBP_USE_THREAD=0 -DWEBP_BUILD_ANIM_UTILS=0 -DWEBP_BUILD_CWEBP=0 -DWEBP_BUILD_DWEBP=0 -DWEBP_BUILD_GIF2WEBP=0 \
  -DWEBP_BUILD_IMG2WEBP=0 -DWEBP_BUILD_VWEBP=0 -DWEBP_BUILD_WEBPINFO=0 -DWEBP_BUILD_WEBPMUX=0 -DWEBP_BUILD_EXTRAS=0 -DWEBP_BUILD_WEBP_JS=0
make -C "$OBJ/webp" -j"$JOBS" webp webpdecoder sharpyuv

# It writes the day of the build into the files, which has to be the same one every time.
emcmake cmake -S "$WORK/mozjpeg" -B "$OBJ/jpeg" -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_FLAGS="-flto" -DCMAKE_POLICY_VERSION_MINIMUM=3.5 \
  -DBUILD=20261230 -DWITH_SIMD=0 -DWITH_TURBOJPEG=0 -DPNG_SUPPORTED=0 -DENABLE_SHARED=0 -DWITH_ARITH_ENC=0 -DWITH_ARITH_DEC=0
make -C "$OBJ/jpeg" -j"$JOBS" jpeg-static

# libavif and libaom go back out of the middle of things with longjmp.
JUMPS="$SIMD -sSUPPORT_LONGJMP=wasm"
emcmake cmake -S "$WORK/libaom" -B "$OBJ/aom" -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_FLAGS="$JUMPS" -DCMAKE_CXX_FLAGS="$JUMPS" -DAOM_TARGET_CPU=generic \
  -DENABLE_CCACHE=0 -DENABLE_DOCS=0 -DENABLE_TESTS=0 -DENABLE_EXAMPLES=0 -DENABLE_TOOLS=0 -DCONFIG_AV1_DECODER=0 -DCONFIG_MULTITHREAD=0 \
  -DCONFIG_RUNTIME_CPU_DETECT=0 -DCONFIG_WEBM_IO=0 -DCONFIG_LIBYUV=0 -DCONFIG_AV1_HIGHBITDEPTH=0 -DCONFIG_DENOISE=0
make -C "$OBJ/aom" -j"$JOBS" aom
emcmake cmake -S "$WORK/libavif" -B "$OBJ/avif" -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_FLAGS="$JUMPS" -DBUILD_SHARED_LIBS=0 -DAVIF_CODEC_AOM=SYSTEM \
  -DAVIF_CODEC_AOM_DECODE=OFF -DAVIF_CODEC_AOM_ENCODE=ON -DAVIF_LIBYUV=OFF -DAVIF_LIBSHARPYUV=OFF -DAVIF_LIBXML2=OFF -DAVIF_ZLIBPNG=OFF -DAVIF_JPEG=OFF \
  -DAVIF_ENABLE_NODISCARD=OFF -DAOM_LIBRARY="$OBJ/aom/libaom.a" -DAOM_INCLUDE_DIR="$WORK/libaom"
make -C "$OBJ/avif" -j"$JOBS" avif

# The memory comes from outside, so whoever starts a codec says how much there is. No JavaScript is made.
link() {
  local name="$1"
  shift
  emcc -O3 -flto -DNDEBUG --no-entry -sSTANDALONE_WASM -sIMPORTED_MEMORY -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=16777216 -sMAXIMUM_MEMORY=2147483648 \
    -sSTACK_SIZE=1048576 -sMALLOC=emmalloc -sFILESYSTEM=0 ${LINK_MORE:-} "$HERE/codecs/common.c" "$HERE/codecs/$name.c" "$@" -o "$WORK/$name.wasm"
}
link webp-write -msimd128 -I"$WORK/libwebp/src" "$OBJ/webp/libwebp.a" "$OBJ/webp/libsharpyuv.a"
link webp-read -msimd128 -I"$WORK/libwebp/src" "$OBJ/webp/libwebpdecoder.a"
link jpeg-read -I"$WORK/mozjpeg" -I"$OBJ/jpeg" "$OBJ/jpeg/libjpeg.a"
link jpeg-write -I"$WORK/mozjpeg" -I"$OBJ/jpeg" "$OBJ/jpeg/libjpeg.a"
link avif-write -msimd128 -sSUPPORT_LONGJMP=wasm -I"$WORK/libavif/include" "$OBJ/avif/libavif_internal.a" "$OBJ/aom/libaom.a"

echo "Built in $WORK. To take the files over: node $HERE/checksums.mjs --take $WORK"
