#include <stdio.h>
#include "jpeglib.h"

/* A broken file ends the instance. The next picture gets a new one, so nothing of this memory is used again. */
static void stop(j_common_ptr info) { (void)info; __builtin_trap(); }
static void say_nothing(j_common_ptr info) { (void)info; }
/* Level -1 is damaged data, which the library would fill with gray and go on. */
static void count(j_common_ptr info, int level) { if (level < 0) info->err->num_warnings++; }

static struct jpeg_error_mgr* quiet(struct jpeg_error_mgr* errors) {
  jpeg_std_error(errors);
  errors->error_exit = stop;
  errors->output_message = say_nothing;
  errors->emit_message = count;
  return errors;
}
