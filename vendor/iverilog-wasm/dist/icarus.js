// Shared facade: queue, timeouts, recycling. Platform-specific bits (asset loading, spawning a worker) are injected
// by node.ts / browser.ts. Everything runs in a worker this library owns.
import { DriverError, isSource, planCompile, RESERVED } from './driver.js';
// ponytail: a safety net, not a fix. Counts JOBS (run() is two: compile, then simulate), so this is ~500 runs.
// With vvp.tgt and the VPIs statically linked, finished instances are freed: 1,000 runs (3,000 instances) with no
// recycling stayed flat in Chromium and grew ~0.03 MB/run in Node. 1,000 jobs bounds that to ~15 MB per worker
// and puts the ~0.3 s respawn at under 1 ms per run. (The MAIN_MODULE build leaked; it needed N = 15.)
const RECYCLE_AFTER = 1000;
const DEFAULT_TIMEOUT = 30_000;
// vvp.tgt and the VPI modules are linked into ivl/vvp. The .vams files are upstream's standard include files.
const SIDE = ['vvp.conf', 'include/constants.vams', 'include/disciplines.vams'];
const enc = new TextEncoder();
const bytes = (f) => Object.fromEntries(Object.entries(f).map(([n, d]) => [n, typeof d === 'string' ? enc.encode(d) : d]));
const norm = (n) => n.replace(/^\/+/, '');
// The path as the worker's FS resolves it: `./out.vvp` and `a/../out.vvp` are `out.vvp`.
const canon = (n) => n.split('/').reduce((a, s) => (s === '..' ? a.slice(0, -1) : s && s !== '.' ? [...a, s] : a), []).join('/');
export async function createIcarus(p) {
    const [ivlpp, ivl, vvp] = await Promise.all(['ivlpp', 'ivl', 'vvp'].map(async (n) => WebAssembly.compile(await p.read(p.assets[`${n}.wasm`]))));
    const side = Object.fromEntries(await Promise.all(SIDE.map(async (f) => [f, await p.read(p.assets[f])])));
    const init = {
        type: 'init', modules: { ivlpp, ivl, vvp }, side,
        glue: Object.fromEntries(['ivlpp', 'ivl', 'vvp'].map((n) => [n, String(p.assets[`${n}.js`])])),
    };
    let port;
    let used = 0;
    let nextId = 0;
    let dead = false;
    let current;
    const spawn = () => {
        const w = p.spawn();
        // A dead or failed worker is never a timeout: reject the job in flight and forget the worker.
        const fail = (e) => {
            if (port !== w)
                return; // already replaced or dropped
            port = undefined;
            w.terminate();
            const c = current;
            current = undefined;
            c?.reject(e);
        };
        w.onMessage((m) => {
            if (m.id === -1)
                return fail(new Error(m.message)); // init failure
            const c = current;
            if (c && m.id === c.id) {
                current = undefined;
                m.type === 'done' ? c.resolve(m.result) : c.reject(new Error(m.message));
            }
        });
        w.onError(fail); // 'error' and unexpected 'exit'
        w.post(init); // cached compiled modules: nothing is fetched or compiled again
        port = w;
    };
    const drop = () => { port?.terminate(); port = undefined; };
    // One job on the worker. Resolves undefined on timeout, after replacing the worker.
    async function exec(job, timeoutMs) {
        if (dead)
            throw new Error('Icarus instance terminated');
        if (port && used >= RECYCLE_AFTER) {
            drop();
        }
        if (!port) {
            spawn();
            used = 0;
        }
        used++;
        const id = ++nextId;
        let timer;
        const timeout = new Promise((res) => { timer = setTimeout(() => res(undefined), timeoutMs); });
        const done = new Promise((resolve, reject) => { current = { id, resolve, reject }; });
        port.post({ ...job, id });
        try {
            const r = await Promise.race([done, timeout]);
            if (r === undefined) {
                current = undefined;
                drop();
                if (dead)
                    throw new Error('Icarus instance terminated');
                spawn();
                used = 0;
            }
            return r;
        }
        finally {
            clearTimeout(timer);
        }
    }
    // FIFO: each call waits for the previous one to settle.
    let tail = Promise.resolve();
    const enqueue = (f) => {
        const r = tail.then(f);
        tail = r.catch(() => { });
        return r;
    };
    // Throws DriverError for a reserved file name, before anything reaches the worker.
    const checkNames = (files) => {
        for (const n of Object.keys(files).map(canon)) {
            if (RESERVED.includes(n))
                throw new DriverError(`file name ${n} is reserved (used by the compiler); rename it`);
        }
    };
    // Throws DriverError for an unsupported flag or no sources, before anything reaches the worker.
    const check = (o) => {
        checkNames(o.files);
        planCompile({ sources: o.sources?.map(norm) ?? Object.keys(o.files).map(norm).filter(isSource), top: o.top, flags: o.flags });
    };
    // ponytail: a timeout of any job is not given partial stdout; the worker is killed and the output is lost.
    // Compile timeout: compile.exitCode 124, no program, so run() returns no sim. run() is compile then simulate
    // under ONE deadline (simulate gets what compile left), so a timeout always says which phase hung.
    const doCompile = async (o) => {
        check(o);
        const r = await exec({ type: 'compile', files: bytes(o.files), sources: o.sources, top: o.top, flags: o.flags }, o.timeoutMs ?? DEFAULT_TIMEOUT);
        return r ?? { compile: { exitCode: 124, stdout: '', stderr: `compile timed out after ${o.timeoutMs ?? DEFAULT_TIMEOUT} ms\n` } };
    };
    const doSimulate = async (program, o = {}) => {
        checkNames(o.files ?? {});
        const r = await exec({ type: 'simulate', files: bytes(o.files ?? {}), plusargs: o.plusargs, program }, o.timeoutMs ?? DEFAULT_TIMEOUT);
        return r ?? { sim: { exitCode: 124, stdout: '', stderr: '', timedOut: true }, files: {} };
    };
    return {
        run: (o) => enqueue(async () => {
            const t0 = Date.now();
            const c = await doCompile(o);
            if (!c.program)
                return { compile: c.compile, files: {} };
            const left = (o.timeoutMs ?? DEFAULT_TIMEOUT) - (Date.now() - t0);
            const s = await doSimulate(c.program, { ...o, timeoutMs: Math.max(1, left) });
            return { compile: c.compile, sim: s.sim, files: s.files };
        }),
        compile: (o) => enqueue(() => doCompile(o)),
        simulate: (program, o) => enqueue(() => doSimulate(program, o)),
        terminate() {
            dead = true;
            drop();
            const c = current;
            current = undefined;
            c?.reject(new Error('Icarus instance terminated'));
        },
    };
}
