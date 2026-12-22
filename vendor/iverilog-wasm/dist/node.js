// Node entry: assets are read from disk (fetch can't read file: URLs), the worker is a worker_threads Worker.
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createIcarus } from './icarus.js';
// Each URL is written out literally so bundlers see and copy the asset. baseUrl overrides all of them.
const defaults = () => ({
    'ivlpp.wasm': new URL('../wasm/ivlpp.wasm', import.meta.url),
    'ivl.wasm': new URL('../wasm/ivl.wasm', import.meta.url),
    'vvp.wasm': new URL('../wasm/vvp.wasm', import.meta.url),
    'ivlpp.js': new URL('../wasm/ivlpp.js', import.meta.url),
    'ivl.js': new URL('../wasm/ivl.js', import.meta.url),
    'vvp.js': new URL('../wasm/vvp.js', import.meta.url),
    'vvp.conf': new URL('../wasm/vvp.conf', import.meta.url),
    'include/constants.vams': new URL('../wasm/include/constants.vams', import.meta.url),
    'include/disciplines.vams': new URL('../wasm/include/disciplines.vams', import.meta.url),
});
// baseUrl: a URL (file:, http:, https:) or a file path, relative paths against the current directory.
function base(b) {
    const u = b instanceof URL || /^(file|https?):/i.test(b) ? new URL(b) : pathToFileURL(resolve(b));
    return new URL(u.href.replace(/\/?$/, '/'));
}
export const Icarus = {
    async load(opts = {}) {
        let assets = defaults();
        if (opts.baseUrl) {
            const b = base(opts.baseUrl);
            assets = Object.fromEntries(Object.keys(assets).map((k) => [k, new URL(k, b)]));
        }
        return createIcarus({
            assets,
            read: async (u) => {
                const url = new URL(u);
                if (url.protocol === 'file:') {
                    const path = fileURLToPath(url);
                    try {
                        return new Uint8Array(await readFile(path));
                    }
                    catch (e) {
                        throw new Error(`iverilog-wasm: cannot load ${path} (${e?.code === 'ENOENT' ? 'file not found' : e?.code ?? e}); check baseUrl`);
                    }
                }
                const res = await fetch(url).catch((e) => { throw new Error(`iverilog-wasm: cannot load ${url} (${e?.message ?? e}); check baseUrl`); });
                if (!res.ok)
                    throw new Error(`iverilog-wasm: cannot load ${url} (HTTP ${res.status}); check baseUrl`);
                return new Uint8Array(await res.arrayBuffer());
            },
            spawn: () => {
                const w = new Worker(new URL('./worker-node.js', import.meta.url));
                w.unref();
                const port = {
                    post: (m) => w.postMessage(m),
                    onMessage: (cb) => { w.on('message', cb); },
                    onError: (cb) => { w.on('error', cb); w.on('exit', (c) => cb(new Error(`worker exited (${c})`))); },
                    terminate: () => { void w.terminate(); },
                };
                return port;
            },
        });
    },
};
export * from './types.js';
export { DriverError } from './driver.js';
