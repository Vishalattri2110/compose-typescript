#include "common.h"
#include "webp/decode.h"

/* Gives 0, or the number of a VP8StatusCode. `most` is the number of pixels that may be unpacked. */
EMSCRIPTEN_KEEPALIVE int read_picture(const uint8_t* bytes, size_t length, double most) {
  WebPDecoderConfig config;
  if (!WebPInitDecoderConfig(&config)) return -1;
  const VP8StatusCode head = WebPGetFeatures(bytes, length, &config.input);
  if (head != VP8_STATUS_OK) return head;
  if (config.input.has_animation) return -2;
  if ((double)config.input.width * config.input.height > most) return -3;
  config.output.colorspace = MODE_RGBA;
  const VP8StatusCode status = WebPDecode(bytes, length, &config);
  if (status != VP8_STATUS_OK) {
    WebPFreeDecBuffer(&config.output);
    return status;
  }
  result_data = config.output.u.RGBA.rgba;
  result_size = (size_t)config.output.width * config.output.height * 4;
  result_width = config.output.width;
  result_height = config.output.height;
  return 0;
}
