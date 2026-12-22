export type FileMap = Record<string, string | Uint8Array>;
export type ToolOutput = {
    exitCode: number;
    stdout: string;
    stderr: string;
};
export type SimOutput = ToolOutput & {
    timedOut: boolean;
};
export type RunOptions = {
    files: FileMap;
    sources?: string[];
    top?: string;
    flags?: string[];
    plusargs?: string[];
    timeoutMs?: number;
};
export type RunResult = {
    compile: ToolOutput;
    sim?: SimOutput;
    files: Record<string, Uint8Array>;
};
export type CompileResult = {
    compile: ToolOutput;
    program?: Uint8Array;
};
export type SimulateResult = {
    sim: SimOutput;
    files: Record<string, Uint8Array>;
};
