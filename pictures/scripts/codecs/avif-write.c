#include "common.h"
#include "avif/avif.h"

/* Gives 0, or the number of an avifResult. `tune` is for measuring: 0 leaves it to libavif, which takes its setting for photographs that people look at; 1 is ssim. */
EMSCRIPTEN_KEEPALIVE int write_picture_with(const uint8_t* rgba, int width, int height, float quality, int speed, int subsample, int tune) {
  avifImage* image = avifImageCreate(width, height, 8, subsample ? AVIF_PIXEL_FORMAT_YUV420 : AVIF_PIXEL_FORMAT_YUV444);
  if (!image) return -1;
  image->matrixCoefficients = AVIF_MATRIX_COEFFICIENTS_BT601;
  avifRGBImage pixels;
  avifRGBImageSetDefaults(&pixels, image);
  pixels.pixels = (uint8_t*)rgba;
  pixels.rowBytes = width * 4;
  /* A picture without a transparent place needs no second picture for that. */
  pixels.ignoreAlpha = AVIF_TRUE;
  for (size_t i = 3, end = (size_t)width * height * 4; i < end; i += 4) {
    if (rgba[i] == 255) continue;
    pixels.ignoreAlpha = AVIF_FALSE;
    break;
  }
  avifResult status = avifImageRGBToYUV(image, &pixels);
  if (status != AVIF_RESULT_OK) return status;
  avifEncoder* encoder = avifEncoderCreate();
  if (!encoder) return -2;
  encoder->maxThreads = 1;
  encoder->quality = encoder->qualityAlpha = (int)quality;
  encoder->speed = speed;
  if (tune == 1) (void)!avifEncoderSetCodecSpecificOption(encoder, "tune", "ssim");
  avifRWData out = AVIF_DATA_EMPTY;
  status = avifEncoderWrite(encoder, image, &out);
  avifEncoderDestroy(encoder);
  avifImageDestroy(image);
  if (status != AVIF_RESULT_OK) return status;
  result_data = out.data;
  result_size = out.size;
  return 0;
}

EMSCRIPTEN_KEEPALIVE int write_picture(const uint8_t* rgba, int width, int height, float quality) {
  return write_picture_with(rgba, width, height, quality, 6, 0, 0);
}
