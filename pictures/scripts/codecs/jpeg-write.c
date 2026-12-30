#include "common.h"
#include "jpeg-common.h"

EMSCRIPTEN_KEEPALIVE int write_picture(const uint8_t* rgba, int width, int height, float quality) {
  struct jpeg_compress_struct info;
  struct jpeg_error_mgr errors;
  unsigned char* out = NULL;
  unsigned long length = 0;
  info.err = quiet(&errors);
  jpeg_create_compress(&info);
  jpeg_mem_dest(&info, &out, &length);
  info.image_width = width;
  info.image_height = height;
  info.input_components = 4;
  info.in_color_space = JCS_EXT_RGBA;
  jpeg_set_defaults(&info);
  jpeg_set_colorspace(&info, JCS_YCbCr);
  jpeg_c_set_int_param(&info, JINT_BASE_QUANT_TBL_IDX, 3);
  info.optimize_coding = TRUE;
  jpeg_set_quality(&info, (int)quality, TRUE);
  info.comp_info[0].h_samp_factor = quality >= 90 ? 1 : 2;
  info.comp_info[0].v_samp_factor = quality >= 80 ? 1 : 2;
  jpeg_simple_progression(&info);
  jpeg_start_compress(&info, TRUE);
  while (info.next_scanline < info.image_height) {
    JSAMPROW line = (JSAMPROW)(rgba + (size_t)info.next_scanline * width * 4);
    jpeg_write_scanlines(&info, &line, 1);
  }
  jpeg_finish_compress(&info);
  jpeg_destroy_compress(&info);
  result_data = out;
  result_size = length;
  return 0;
}
