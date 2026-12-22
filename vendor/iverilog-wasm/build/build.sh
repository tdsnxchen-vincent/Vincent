#!/bin/sh
# Icarus Verilog (upstream/, never modified) -> WebAssembly. Runs inside the build container with the repo at /w.
# Builds in a copy under build/out/ and writes the browser/node modules to wasm/.
set -e
OUT=/w/build/out
# On any failure, show the tail of the logs so the failing step is visible.
trap 's=$?; if [ $s -ne 0 ]; then for f in "$OUT"/configure.log "$OUT"/make.log; do [ -f "$f" ] && { echo "=== tail of $f ==="; tail -n 40 "$f"; }; done; fi' EXIT
rm -rf "$OUT" /w/wasm
mkdir -p "$OUT" /w/wasm
(cd /w/upstream && tar --exclude=.git -cf - .) | tar -xf - -C "$OUT"
cd "$OUT"
# The repo root is "type": "module"; configure runs extensionless Emscripten node scripts that need CommonJS.
echo '{"type":"commonjs"}' > package.json
sh autoconf.sh > configure.log 2>&1
emconfigure ./configure CFLAGS="-O2 -fPIC" CXXFLAGS="-O2 -fPIC -std=c++11" LDFLAGS="" >> configure.log 2>&1

# Default link first (builds draw_tt etc.); the executables are then relinked as modules below.
emmake make -j"$(nproc)" > make.log 2>&1

WEB="-O2 -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=8MB -sINITIAL_MEMORY=32MB -sMODULARIZE=1 -sEXPORT_ES6=1 -sINVOKE_RUN=0 -sEXIT_RUNTIME=1 -sFORCE_FILESYSTEM=1 -sEXPORTED_RUNTIME_METHODS=FS,callMain -sENVIRONMENT=web,worker,node"

# Static link: vvp.tgt goes into ivl and the six VPI modules into ivl and vvp (ivl runs their startup routines to
# learn system function types), so a run does no dlopen and the executables
# are not MAIN_MODULEs (instantiating a MAIN_MODULE plus dlopen of its side modules cost ~0.4 s per run).
# build/dlshim.c answers upstream's dlopen/dlsym by file name. Each VPI module defines the same global
# vlog_startup_routines, so the six files that define it are recompiled here with it renamed (no source edits).
# Prints a make variable of the Makefile in directory $1.
mkvar() { make -s --no-print-directory -C "$1" --eval='print-%: ; @echo $($*)' "print-$2"; }
VPICC="$(mkvar vpi CPPFLAGS) $(mkvar vpi CFLAGS)"
VPIO=$(for v in O OPP V2005 VA_MATH V2009 VHDL_SYS VHDL_TEXTIO; do mkvar vpi $v; done | tr ' ' '\n' | grep . | sort -u)
for pair in system:sys_table v2009:v2009_table vhdl_sys:vhdl_table vhdl_textio:vhdl_textio v2005_math:v2005_math va_math:va_math; do
  m=${pair%%:*}; f=${pair#*:}
  (cd vpi && emcc $VPICC -Dvlog_startup_routines=vpi_startup_$m -c $f.c -o static_$f.o) >> make.log 2>&1
  VPIO=$(echo "$VPIO" | sed "s/^$f\.o\$/static_$f.o/")
done
VPIO=$(echo "$VPIO" | sed 's|^|../vpi/|' | tr '\n' ' ')
TGTO=$(mkvar tgt-vvp O | tr ' ' '\n' | grep . | sed 's|^|tgt-vvp/|' | tr '\n' ' ')
emcc -O2 -DSHIM_IVL -c /w/build/dlshim.c -o dlshim-ivl.o
emcc -O2 -DSHIM_VVP -c /w/build/dlshim.c -o dlshim-vvp.o

rm -f ivl ivl.wasm ivlpp/ivlpp ivlpp/ivlpp.wasm vvp/vvp vvp/vvp.wasm
emmake make ivl LDFLAGS="$WEB -sEXPORT_NAME=IVL" dllib="$TGTO $(echo "$VPIO" | sed 's|\.\./vpi/|vpi/|g') dlshim-ivl.o" >> make.log 2>&1
emmake make -C ivlpp LDFLAGS="$WEB -sEXPORT_NAME=IVLPP" >> make.log 2>&1
emmake make -C vvp LDFLAGS="$WEB -sEXPORT_NAME=VVP" LIBS="$VPIO ../dlshim-vvp.o" dllib= >> make.log 2>&1

cp ivl /w/wasm/ivl.js; cp ivl.wasm /w/wasm/
cp ivlpp/ivlpp /w/wasm/ivlpp.js; cp ivlpp/ivlpp.wasm /w/wasm/
cp vvp/vvp /w/wasm/vvp.js; cp vvp/vvp.wasm /w/wasm/
cp tgt-vvp/vvp.conf /w/wasm/
# Upstream's standard include files (installed to <libdir>/ivl/include natively); the engine puts them in /base/include.
mkdir -p /w/wasm/include && cp constants.vams disciplines.vams /w/wasm/include/
# The glue is ESM (-sEXPORT_ES6): loaded by URL with import(), so wasm/ needs no package.json marker.
ls -la /w/wasm /w/wasm/include
