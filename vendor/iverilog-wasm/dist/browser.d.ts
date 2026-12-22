import type { Icarus as IcarusApi } from './icarus.js';
export declare const Icarus: {
    load(opts?: {
        baseUrl?: string | URL;
    }): Promise<IcarusApi>;
};
export type Icarus = IcarusApi;
export * from './types.js';
export { DriverError } from './driver.js';
