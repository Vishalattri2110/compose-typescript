#include "common.h"
#include "webp/encode.h"

/* Gives 0, or the number of a WebPEncodingError. */
EMSCRIPTEN_KEEPALIVE int write_picture(const uint8_t* rgba, int width, int height, float quality) {
  WebPConfig config;
  WebPPicture picture;
  WebPMemoryWriter writer;
  if (!WebPConfigInit(&config) || !WebPPictureInit(&picture)) return -1;
  config.quality = quality;
  config.method = 4;
  config.alpha_filtering = 2;
  if (!WebPValidateConfig(&config)) return -2;
  picture.width = width;
  picture.height = height;
  picture.writer = WebPMemoryWrite;
  picture.custom_ptr = &writer;
  WebPMemoryWriterInit(&writer);
  const int fine = WebPPictureImportRGBA(&picture, rgba, width * 4) && WebPEncode(&config, &picture);
  WebPPictureFree(&picture);
  if (!fine) {
    WebPMemoryWriterClear(&writer);
    return picture.error_code ? picture.error_code : -3;
  }
  result_data = writer.mem;
  result_size = writer.size;
  return 0;
}
