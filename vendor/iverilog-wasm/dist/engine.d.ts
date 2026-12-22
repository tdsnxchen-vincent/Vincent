import type { CompileResult, RunResult, SimulateResult } from './types.js';
export type Init = {
    type: 'init';
    modules: {
        ivlpp: WebAssembly.Module;
        ivl: WebAssembly.Module;
        vvp: WebAssembly.Module;
    };
    side: Record<string, Uint8Array>;
    glue: Record<'ivlpp' | 'ivl' | 'vvp', string>;
};
export type Job = {
    type: 'run' | 'compile' | 'simulate';
    id: number;
    files: Record<string, Uint8Array>;
    sources?: string[];
    top?: string;
    flags?: string[];
    plusargs?: string[];
    program?: Uint8Array;
};
export type Done = {
    type: 'done';
    id: number;
    result: RunResult | CompileResult | SimulateResult;
};
export declare function initEngine(msg: Init): Promise<unknown>;
export declare function runJob(job: Job): Promise<Done['result']>;
