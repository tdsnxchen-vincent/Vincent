# iverilog-wasm

[Icarus Verilog](https://steveicarus.github.io/iverilog/) 12 (by Stephen Williams and contributors) compiled to
WebAssembly, so you can compile and simulate Verilog and SystemVerilog in the browser or in Node, with the same output
as the native `iverilog`/`vvp`. The simulator runs in a worker and never blocks the page.

Built with AI assistance: Claude (Anthropic) wrote most of the build scripts, the TypeScript port of the `iverilog`
driver and the tests, under my direction and review. Correctness does not rest on trusting that code: every release is
checked output-for-output against native Icarus Verilog (see Parity).

## Install

```sh
npm install iverilog-wasm
```

The package is ESM only (`import`, no `require`). It needs Node 20 or later, or a browser with module workers.

CDN (an ES module; the `.wasm` files are loaded relative to it). The CDN must send CORS headers (jsDelivr does), because
the worker is started from a same-origin Blob URL that imports the CDN copy. A page CSP needs the CDN origin in
`script-src`, `worker-src` (plus `blob:`) and `connect-src`, and `'wasm-unsafe-eval'` in `script-src`. Without a `worker-src`, `script-src` must include `blob:` for the CDN path:

```js
import { Icarus } from 'https://cdn.jsdelivr.net/npm/iverilog-wasm@<v>/dist/browser.js';
```

Or download the release zip from the GitHub [releases page](https://github.com/aimarket/iverilog-wasm/releases). It holds `package.json`, `dist/`,
`wasm/`, the licence files, this README and the build scripts; `npm run release:zip` (`scripts/release-zip.sh`) makes
it (`iverilog-wasm-<version>.zip`).

## Quick start

```js
import { Icarus } from 'iverilog-wasm';

const icarus = await Icarus.load();
const r = await icarus.run({
  files: { 'top.sv': dutSource, 'tb.sv': testbenchSource },
  top: 'tb',
  flags: ['-g2012'],
  timeoutMs: 10_000,
});
console.log(r.compile.stderr, r.sim?.stdout); // r.sim is absent if compilation failed
icarus.terminate();
```

## API

- `Icarus.load(opts?)` returns an instance. `opts.baseUrl` loads the `wasm/` files (`.wasm`, `.js`, `vvp.conf`,
  `include/*.vams`) from somewhere else. In the browser it may be relative to the page. In Node it is a URL
  (`file:`, `http:`, `https:`) or a file path, relative to the current directory. A missing file rejects with
  `iverilog-wasm: cannot load <url> (HTTP <status>); check baseUrl` (Node: `(file not found)`).
- `run({ files, sources?, top?, flags?, plusargs?, timeoutMs? })` compiles, then simulates. Returns
  `{ compile, sim?, files }`.
  - `files` maps a name to a string or `Uint8Array`: sources, include files, `$readmemh` data.
  - `sources` lists the files to compile, in order (default: every file in `files` ending in `.v`, `.sv` or `.vl`).
    Headers (`.vh`, `.svh`, anything else) are only read through `` `include ``, as with native `iverilog *.v *.sv`.
  - The names `out.vvp`, `ivrlg`, `ivrlg2`, `ivrlh` and `ivrli` are reserved (the compiled program and the driver's
    config files) and throw `DriverError`.
  - `top` is the `-s` root module. `flags` are `iverilog` flags (below). `plusargs` go to `vvp` (`+name=value`).
  - `timeoutMs` (default 30 s) covers compile and simulate together. If the simulation runs out of time it is
    killed, `sim.timedOut` is true and `sim.exitCode` is 124. If compilation runs out of time, `compile.exitCode`
    is 124 and there is no `sim`. Output of a killed job is lost.
  - `compile` and `sim` are `{ exitCode, stdout, stderr }` (`sim` also has `timedOut`). `stdout` and `stderr` are
    UTF-8-decoded strings, so bytes that are not valid UTF-8 (`$write("%c", 8'hff)`) come back as U+FFFD. For
    byte-exact output, write to a file (`$fopen`/`$fwrite`) and read it from `files`.
  - `files` in the result holds what the design wrote (VCD dumps, `$fopen` files) as `Uint8Array`.
- `compile({ files, sources?, top?, flags?, timeoutMs? })` returns `{ compile, program? }`. `program` is the compiled
  `vvp` image.
- `simulate(program, { files?, plusargs?, timeoutMs? })` runs a compiled image and returns `{ sim, files }`.
- `terminate()` stops the worker. Jobs are queued and run one at a time.
- `DriverError` is thrown for flags outside the supported subset, no sources, or a reserved file name.
- The standard include directory holds upstream's `constants.vams` and `disciplines.vams`
  (`` `include "disciplines.vams" `` with `-gverilog-ams`), as in a native install.

All types are in `dist/types.d.ts`.

## Supported flags

The `iverilog` driver is ported to TypeScript for a subset of its flags:

- `-s <module>` (or the `top` option), `-D<name>[=value]`, `-I<dir>`
- `-g<generation>`: `1995`, `2001`, `2001-noconfig`, `2005`, `2005-sv`, `2009`, `2012`, `1`, `2`, `2x`, and
  `[no-]` `xtypes`, `icarus-misc`, `specify`, `assertions`, `std-include`, `relative-include`, `io-range-error`,
  `strict-ca-eval`, `strict-expr-width`, `shared-loop-index`, `verilog-ams`; also `supported-assertions`
- `-W<class>` and `-Wno-<class>`: `all` (`-Wall` only; there is no `-Wno-all`), `anachronisms`, `floating-nets`, `implicit`, `implicit-dimensions`,
  `macro-replacement`, `portbind`, `select-range`, `timescale`, `infloop`, `sensitivity-entire-vector`,
  `sensitivity-entire-array`. `-Wno-infloop` and `-Wno-macro-replacement` are accepted and do nothing, as in native
  (which prints "Ignoring unknown warning class"; that note is not reproduced).

Anything else (`-y`, `-m`, `-L`, `-c`, `-f`, `-o`, `-t`, and so on) throws `DriverError`.

## Parity

The output matches native Icarus Verilog 12.0 on 256 of 256 cases: the 156 VerilogEval references, 89
mutants, and a few library and error cases. It compares compile exit code and stderr, simulation exit code, stdout
and stderr, and output files byte for byte. Run it yourself with `npm run parity` (needs a native `iverilog` 12); it writes
`parity-report.json`. CI runs it on every push against Ubuntu's native Icarus 12 ([CI runs](https://github.com/aimarket/iverilog-wasm/actions/workflows/ci.yml); the parity report is an artifact of each run).

Speed: on a desktop (headless Chromium) the median is 13 ms per run across all references, p95 238 ms, simulator
load 36-46 ms. On a phone (OnePlus 13, Chrome 158) all 159 references are identical, with a median of 11 ms per run and
p95 231 ms: see [`bench/phone-results.md`](bench/phone-results.md).

## Limitations

- iOS is untested. A WebKit (desktop) smoke run is configured in CI, but CI has not run yet, and it would not be real iOS Safari anyway.
- No VHDL (`vhdlpp` is not built).
- No other code generators: only the `vvp` target, so no `-tvlog95`, `-tnull` and the like.
- No `-y`/`-m`/`-L` and other unsupported flags; they throw `DriverError`. There is no library search; pass every file.
- Only the six built-in VPI modules (system, v2005_math, v2009, va_math, vhdl_sys, vhdl_textio). No `-m` loading.
- One simulation at a time per instance.

## Bundlers

Tested with Vite; other bundlers untested, except one webpack check (below).

The browser entry loads its `.wasm` files with `new URL('../wasm/…', import.meta.url)` and starts a module worker
with `new URL('./worker-browser.js', import.meta.url)`. The worker loads the Emscripten glue with a plain `import()` of
a URL, marked `/* @vite-ignore */` and `/* webpackIgnore: true */` so bundlers leave it alone.
Tested with Vite 8: `vite build` plus `vite preview`, and the dev server, both work with no config (no
`optimizeDeps.exclude` needed). Under a bundler, `Icarus.load()` needs no `baseUrl`. Vite inlines small side files as
`data:` URLs, so a page with a strict CSP also needs `data:` in `connect-src`.

webpack 5 was checked once (5.113, webpack-cli 6, a production build run in headless Chromium: count10 passes) with
no library-specific config. The library marks its non-asset `import()` and `new URL()` with
`/* webpackIgnore: true */`; an older webpack 5 that ignores that comment on `new URL()` fails at runtime with
"Cannot find module './worker-browser.js'".

## Building from source

Needs Docker and the `upstream/` submodule (`git clone --recursive`).

```sh
npm ci
npm run build:wasm   # emsdk 3.1.74 in Docker; writes wasm/
npm run build        # TypeScript to dist/
npm test
```

`npm run parity` needs a native `iverilog` 12.

## Corresponding source

The package compiles the unmodified Icarus Verilog source, tag `v12_0` (commit
`4fd5291632232fbe1ba49b2c26bb6b2bf1c6c9cf`, https://github.com/steveicarus/iverilog), plus a small dlopen shim,
`build/dlshim.c`, written for this package. The build scripts and the shim ship in the npm package under `build/`.
The full repository is at https://github.com/aimarket/iverilog-wasm and pins the upstream tag as the `upstream/` submodule.
The written offer in `NOTICE` also applies.

## License and credits

GPL-2.0-or-later; see `COPYING` and `NOTICE`. Icarus Verilog is copyright Stephen Williams and the Icarus Verilog
contributors. The test problems come from NVIDIA's [VerilogEval](https://github.com/NVlabs/verilog-eval) (MIT).
