#include "common.h"
#include "jpeg-common.h"

/* Real files have about ten. Each further one costs a pass over the whole picture, however few bytes it has. */
#define MOST_SCANS 100

static void watch(j_common_ptr info) {
  if (((j_decompress_ptr)info)->input_scan_number > MOST_SCANS) __builtin_trap();
}

EMSCRIPTEN_KEEPALIVE int read_picture(const uint8_t* bytes, size_t length, double most) {
  struct jpeg_decompress_struct info;
  struct jpeg_error_mgr errors;
  struct jpeg_progress_mgr progress;
  info.err = quiet(&errors);
  jpeg_create_decompress(&info);
  progress.progress_monitor = watch;
  info.progress = &progress;
  jpeg_mem_src(&info, bytes, length);
  jpeg_read_header(&info, TRUE);
  if ((double)info.image_width * info.image_height > most) return -3;
  const int is_print = info.jpeg_color_space == JCS_CMYK || info.jpeg_color_space == JCS_YCCK;
  info.out_color_space = is_print ? JCS_CMYK : JCS_EXT_RGBA;
  jpeg_start_decompress(&info);
  const size_t row = (size_t)info.output_width * 4;
  uint8_t* pixels = malloc(row * info.output_height);
  if (!pixels) return -4;
  while (info.output_scanline < info.output_height) {
    JSAMPROW line = pixels + row * info.output_scanline;
    jpeg_read_scanlines(&info, &line, 1);
    if (!is_print) continue;
    /* Adobe writes the four inks the other way round. */
    for (size_t x = 0; x < row; x += 4) {
      const int black = info.saw_Adobe_marker ? line[x + 3] : 255 - line[x + 3];
      for (int i = 0; i < 3; i++) line[x + i] = (info.saw_Adobe_marker ? line[x + i] : 255 - line[x + i]) * black / 255;
      line[x + 3] = 255;
    }
  }
  jpeg_finish_decompress(&info);
  result_data = pixels;
  result_width = info.output_width;
  result_height = info.output_height;
  result_size = row * info.output_height;
  const long damage = errors.num_warnings;
  jpeg_destroy_decompress(&info);
  return damage ? -5 : 0;
}
