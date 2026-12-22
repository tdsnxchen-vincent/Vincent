import type { CompileResult, FileMap, RunOptions, RunResult, SimulateResult } from './types.js';
export interface Port {
    post(msg: unknown): void;
    onMessage(cb: (m: any) => void): void;
    onError(cb: (e: Error) => void): void;
    terminate(): void;
}
export type Platform = {
    assets: Record<string, string | URL>;
    read(url: string | URL): Promise<Uint8Array>;
    spawn(): Port;
};
export interface Icarus {
    run(o: RunOptions): Promise<RunResult>;
    compile(o: Omit<RunOptions, 'plusargs'>): Promise<CompileResult>;
    simulate(program: Uint8Array, o?: {
        files?: FileMap;
        plusargs?: string[];
        timeoutMs?: number;
    }): Promise<SimulateResult>;
    terminate(): void;
}
export declare function createIcarus(p: Platform): Promise<Icarus>;
