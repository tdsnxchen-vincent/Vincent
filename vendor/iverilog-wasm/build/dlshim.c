/* Static stand-ins for dlopen/dlsym/dlclose (our code, not upstream). ivl's code generator (vvp.tgt) is linked
 * into ivl and the six VPI modules into both ivl and vvp; upstream's loaders still dlopen them by file name and
 * find them here. Built twice: -DSHIM_IVL for ivl, -DSHIM_VVP for vvp. Each module's vlog_startup_routines is
 * compiled under a per-module name (see build.sh), since all six define the same global. */
#include <dlfcn.h>
#include <string.h>

struct sym { const char *name; void *addr; };
struct lib { const char *file; const struct sym *syms; };

#define VPI(m) extern void (*vpi_startup_##m[])(void); \
  static const struct sym s_##m[] = { { "vlog_startup_routines", (void *)vpi_startup_##m }, { 0, 0 } };
VPI(system) VPI(v2009) VPI(vhdl_sys) VPI(vhdl_textio) VPI(v2005_math) VPI(va_math)
#define VPI_LIBS { "system.vpi", s_system }, { "v2009.vpi", s_v2009 }, { "vhdl_sys.vpi", s_vhdl_sys }, \
  { "vhdl_textio.vpi", s_vhdl_textio }, { "v2005_math.vpi", s_v2005_math }, { "va_math.vpi", s_va_math }
#ifdef SHIM_IVL
/* ivl runs each module's startup routines too, against its own vpi_* stubs, to learn system function types. */
extern int target_design(void *);
extern const char *target_query(const char *);
static const struct sym tgt[] = { { "target_design", (void *)target_design }, { "target_query", (void *)target_query }, { 0, 0 } };
static const struct lib libs[] = { { "vvp.tgt", tgt }, VPI_LIBS, { 0, 0 } };
#else
static const struct lib libs[] = { VPI_LIBS, { 0, 0 } };
#endif

/* libc's dlerror stays (its object is linked anyway, for thread cleanup); this sets its message. */
void __dl_seterr(const char *, ...);

void *dlopen(const char *path, int flags) {
  (void)flags;
  const char *b = path ? strrchr(path, '/') : 0;
  b = b ? b + 1 : path;
  for (const struct lib *l = libs; b && l->file; l++) if (strcmp(b, l->file) == 0) return (void *)l;
  __dl_seterr("%s: not linked into this build", path ? path : "(null)");
  return 0;
}

void *dlsym(void *restrict h, const char *restrict name) {
  for (const struct sym *s = ((const struct lib *)h)->syms; s->name; s++) if (strcmp(s->name, name) == 0) return s->addr;
  __dl_seterr("%s: symbol not found", name);
  return 0;
}

int dlclose(void *h) { (void)h; return 0; }
