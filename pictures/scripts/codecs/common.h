#include <emscripten/emscripten.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

/* What a codec made. One picture at a time, and every instance makes one after the other. */
extern uint8_t* result_data;
extern size_t result_size;
extern int result_width;
extern int result_height;
