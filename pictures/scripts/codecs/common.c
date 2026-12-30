#include "common.h"

uint8_t* result_data = NULL;
size_t result_size = 0;
int result_width = 0;
int result_height = 0;

EMSCRIPTEN_KEEPALIVE uint8_t* take(size_t size) { return malloc(size); }
EMSCRIPTEN_KEEPALIVE void give(uint8_t* data) { free(data); }
EMSCRIPTEN_KEEPALIVE uint8_t* data(void) { return result_data; }
EMSCRIPTEN_KEEPALIVE size_t size(void) { return result_size; }
EMSCRIPTEN_KEEPALIVE int width(void) { return result_width; }
EMSCRIPTEN_KEEPALIVE int height(void) { return result_height; }
