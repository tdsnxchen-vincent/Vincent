// Browser entry: assets are fetched, the worker is a module Web Worker.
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
// A module worker must be same-origin. When the library is served from a CDN, start it from a same-origin Blob URL
// that imports the real (absolute) worker URL; the CDN must send CORS headers (jsDelivr does). The worker's own
// relative imports still resolve against the CDN URL.
function crossOriginWorker(url) {
    const blob = URL.createObjectURL(new Blob([`import ${JSON.stringify(url.href)};`], { type: 'text/javascript' }));
    const w = new Worker(blob, { type: 'module' });
    setTimeout(() => URL.revokeObjectURL(blob), 5000); // after the worker has fetched it
    return w;
}
export const Icarus = {
    async load(opts = {}) {
        let assets = defaults();
        if (opts.baseUrl) {
            // Relative to the page; absolute, because the worker imports the glue by these URLs.
            const b = new URL(String(opts.baseUrl).replace(/\/?$/, '/'), location.href);
            assets = Object.fromEntries(Object.keys(assets).map((k) => [k, new URL(k, b)]));
        }
        return createIcarus({
            assets,
            read: async (u) => {
                const res = await fetch(u).catch((e) => { throw new Error(`iverilog-wasm: cannot load ${u} (${e?.message ?? e}); check baseUrl`); });
                if (!res.ok)
                    throw new Error(`iverilog-wasm: cannot load ${u} (HTTP ${res.status}); check baseUrl`);
                return new Uint8Array(await res.arrayBuffer());
            },
            spawn: () => {
                // The literal new Worker(new URL(...)) form must appear exactly once: Vite/webpack detect it to bundle the worker.
                // The origin test uses a non-literal name so bundlers do not treat it as a second asset; webpackIgnore keeps
                // webpack from turning it into a module context (which throws "Cannot find module").
                const name = './worker-browser.js';
                const url = new URL(/* webpackIgnore: true */ name, import.meta.url);
                const w = url.origin === location.origin
                    ? new Worker(new URL('./worker-browser.js', import.meta.url), { type: 'module' })
                    : crossOriginWorker(url);
                return {
                    post: (m) => w.postMessage(m),
                    onMessage: (cb) => { w.onmessage = (e) => cb(e.data); },
                    // A worker that fails to load (e.g. blocked by CSP) gives an ErrorEvent with an empty message.
                    onError: (cb) => {
                        w.onerror = (e) => {
                            e.preventDefault();
                            cb(new Error(e.message || `iverilog-wasm: worker failed to start (${url}); check CSP worker-src`));
                        };
                    },
                    terminate: () => w.terminate(),
                };
            },
        });
    },
};
export * from './types.js';
export { DriverError } from './driver.js';
