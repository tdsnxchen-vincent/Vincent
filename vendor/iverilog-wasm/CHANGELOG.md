# Changelog

## 12.0.0-rc.1

First release candidate. Versions track the Icarus Verilog release they build (12.0).

- Icarus Verilog `v12_0` (unmodified) compiled to WebAssembly: `ivlpp`, `ivl` and `vvp`, with the six built-in VPI
  modules linked in, and upstream's `constants.vams` and `disciplines.vams` on the standard include path.
- API: `Icarus.load()`, `run()`, `compile()`, `simulate()`, `terminate()`. Runs in a Web Worker (browser) or worker
  thread (Node). A relative `baseUrl` works (browser: relative to the page; Node: relative to the current directory).
- A TypeScript port of the `iverilog` driver for the supported flag subset; other flags throw `DriverError`, and so do
  reserved file names (`out.vvp` and the driver's config files, also as `./out.vvp` or `a/../out.vvp`).
- The default `sources` are the `.v`, `.sv` and `.vl` files; headers (`.vh`, `.svh`) come in through `` `include ``.
- Source text that is not UTF-8 (a Latin-1 byte in a string literal) reaches `ivl` unchanged, as in native.
- Readable errors for a missing asset (`cannot load <url> (HTTP 404); check baseUrl`) and a worker that fails to start.
- Works under Vite with no config; `/* webpackIgnore: true */` on the glue `import()` for webpack.
- Output matches native `iverilog` 12.0 on 256 of 256 cases (`npm run parity`); stdout/stderr compared as bytes.
- Benchmarked on a phone (OnePlus 13, Chrome): 159 of 159 references identical, median 11 ms per run. iOS is untested.
- Release zip (`npm run release:zip`) with `package.json`, `dist/`, `wasm/`, the licence files and the build scripts.
- Known limits: a job that times out returns no partial output, and output size is not capped yet (planned for rc.2).
