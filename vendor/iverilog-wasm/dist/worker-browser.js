// Browser adapter: module Web Worker (new Worker(url, {type:'module'})) message loop around engine.ts.
import { initEngine, runJob } from './engine.js';
const ctx = self;
ctx.onmessage = async ({ data }) => {
    if (data.type === 'init') {
        initEngine(data).catch((e) => ctx.postMessage({ type: 'error', id: -1, message: String(e?.stack ?? e) }));
        return;
    }
    try {
        ctx.postMessage({ type: 'done', id: data.id, result: await runJob(data) });
    }
    catch (e) {
        ctx.postMessage({ type: 'error', id: data.id, message: String(e?.stack ?? e) });
    }
};
