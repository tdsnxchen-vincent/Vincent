// Worker-side engine: one compile-and-simulate (ivlpp -> ivl -> vvp), each tool in a fresh module instance.
// Platform-neutral: no DOM, no node:*. The Emscripten glue is ESM (-sEXPORT_ES6); `Init.glue` carries its URLs and
// each is loaded with dynamic import(), so there is no eval and it works in a Node worker and a module Web Worker.
import { isSource, planCompile } from './driver.js';
let init;
let ready = Promise.resolve();
const factories = {};
// Returns when the glue is loaded; runJob also waits for it, so jobs may be posted right after init.
export function initEngine(msg) {
    init = msg;
    ready = Promise.all(['ivlpp', 'ivl', 'vvp'].map(async (k) => {
        factories[k] = (await import(/* webpackIgnore: true */ /* @vite-ignore */ msg.glue[k])).default;
    }));
    return ready;
}
const dec = new TextDecoder();
const BASE = '/base';
const WORK = '/work';
// vvp.tgt and the VPI modules are linked into ivl/vvp (build/dlshim.c). vvp still stat()s each module file before
// its dlopen, so empty placeholders stand in for them.
const VPI = ['system', 'v2009', 'vhdl_sys', 'vhdl_textio', 'v2005_math', 'va_math'];
const EMPTY = new Uint8Array(0);
// Run one tool in a fresh instance. Files in `put` are written before the run; those named in `take` are read back.
async function tool(name, args, put, stdin, take) {
    const out = [];
    const err = [];
    let pos = 0;
    const wasm = init.modules[name];
    const M = await factories[name]({
        // Character-level hooks (not print/printErr): trailing newlines survive.
        stdout: (c) => { if (c !== null)
            out.push(c & 255); },
        stderr: (c) => { if (c !== null)
            err.push(c & 255); },
        stdin: () => (stdin && pos < stdin.length ? stdin[pos++] : null),
        instantiateWasm(imports, done) {
            WebAssembly.instantiate(wasm, imports).then((inst) => done(inst, wasm));
            return {};
        },
    });
    M.FS.mkdirTree(WORK);
    M.FS.mkdirTree(BASE);
    for (const [f, data] of Object.entries(init.side)) {
        const p = `${BASE}/${f}`;
        M.FS.mkdirTree(p.slice(0, p.lastIndexOf('/')));
        M.FS.writeFile(p, data);
    }
    if (name === 'vvp')
        for (const m of VPI)
            M.FS.writeFile(`${BASE}/${m}.vpi`, EMPTY);
    for (const [p, data] of Object.entries(put)) {
        const dir = p.slice(0, p.lastIndexOf('/'));
        if (dir)
            M.FS.mkdirTree(dir);
        M.FS.writeFile(p, data);
    }
    M.FS.chdir(WORK);
    let code;
    try {
        code = M.callMain(args);
    }
    catch (e) {
        // Emscripten throws ExitStatus on exit (EXIT_RUNTIME=1).
        if (typeof e?.status === 'number')
            code = e.status;
        else {
            code = -1;
            err.push(...new TextEncoder().encode(`\n${e?.stack ?? e}\n`));
        }
    }
    const got = take ? take(M.FS) : {};
    const raw = new Uint8Array(out); // ivlpp's output goes to ivl as bytes: source text need not be UTF-8
    return { code, raw, stdout: dec.decode(raw), stderr: dec.decode(new Uint8Array(err)), got };
}
const enc = new TextEncoder();
const norm = (n) => n.replace(/^\/+/, '');
// Every regular file under /work except `skip` (inputs, unless their bytes changed).
function collect(FS, inputs, skip) {
    const res = {};
    const walk = (dir) => {
        for (const n of FS.readdir(dir)) {
            if (n === '.' || n === '..')
                continue;
            const p = `${dir}/${n}`;
            if (FS.isDir(FS.stat(p).mode)) {
                walk(p);
                continue;
            }
            const rel = p.slice(WORK.length + 1);
            if (skip.has(rel))
                continue;
            const data = FS.readFile(p);
            const before = inputs[rel];
            if (before && before.length === data.length && before.every((b, i) => b === data[i]))
                continue;
            res[rel] = new Uint8Array(data);
        }
    };
    walk(WORK);
    return res;
}
async function compile(job) {
    const files = {};
    for (const [n, d] of Object.entries(job.files))
        files[norm(n)] = d;
    const sources = job.sources?.map(norm) ?? Object.keys(files).filter(isSource);
    const plan = planCompile({ sources, top: job.top, flags: job.flags });
    const put = {};
    for (const [n, d] of Object.entries(files))
        put[`${WORK}/${n}`] = d;
    for (const [p, s] of Object.entries(plan.configFiles))
        put[p] = enc.encode(s);
    const pp = await tool('ivlpp', plan.ivlppArgs, put);
    if (pp.code !== 0)
        return { compile: { exitCode: pp.code, stdout: '', stderr: pp.stderr } };
    const ivl = await tool('ivl', plan.ivlArgs, put, pp.raw, (FS) => {
        try {
            return { program: FS.readFile(`${WORK}/out.vvp`) };
        }
        catch {
            return {};
        }
    });
    const compileOut = { exitCode: ivl.code, stdout: ivl.stdout, stderr: pp.stderr + ivl.stderr };
    return ivl.code === 0 && ivl.got.program ? { compile: compileOut, program: new Uint8Array(ivl.got.program) } : { compile: compileOut };
}
async function simulate(job, program) {
    const files = {};
    for (const [n, d] of Object.entries(job.files))
        files[norm(n)] = d;
    const put = { [`${WORK}/out.vvp`]: program };
    for (const [n, d] of Object.entries(files))
        put[`${WORK}/${n}`] = d;
    let written = {};
    const r = await tool('vvp', ['-M', BASE, '-n', `${WORK}/out.vvp`, ...(job.plusargs ?? [])], put, undefined, (FS) => (written = collect(FS, files, new Set(['out.vvp']))));
    return { sim: { exitCode: r.code, stdout: r.stdout, stderr: r.stderr, timedOut: false }, files: written };
}
export async function runJob(job) {
    if (!init)
        throw new Error('engine not initialised');
    await ready;
    if (job.type === 'simulate')
        return simulate(job, job.program);
    const c = await compile(job);
    if (job.type === 'compile')
        return c;
    if (!c.program)
        return { compile: c.compile, files: {} };
    const s = await simulate(job, c.program);
    return { compile: c.compile, sim: s.sim, files: s.files };
}
