export type DriverPlan = {
    ivlppArgs: string[];
    ivlArgs: string[];
    configFiles: Record<string, string>;
};
export declare class DriverError extends Error {
    constructor(message: string);
}
export declare const isSource: (n: string) => boolean;
export declare const RESERVED: string[];
export declare function planCompile(opts: {
    sources: string[];
    top?: string;
    flags?: string[];
}): DriverPlan;
