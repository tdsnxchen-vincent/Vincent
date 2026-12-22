// Node adapter: worker_threads message loop around engine.ts.
import { parentPort } from 'node:worker_threads';
import { initEngine, runJob } from './engine.js';
parentPort.on('message', async (msg) => {
    if (msg.type === 'init') {
        initEngine(msg).catch((e) => parentPort.postMessage({ type: 'error', id: -1, message: String(e?.stack ?? e) }));
        return;
    }
    try {
        const result = await runJob(msg);
        parentPort.postMessage({ type: 'done', id: msg.id, result });
    }
    catch (e) {
        parentPort.postMessage({ type: 'error', id: msg.id, message: String(e?.stack ?? e) });
    }
    finally {
        process.exitCode = 0; // the Emscripten node glue sets process.exitCode on every tool exit
    }
});
