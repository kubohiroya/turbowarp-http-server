import type { HttpMethodV2 } from './ir-v2/types.js';
interface GuardBlock {
    opcode?: unknown;
    inputs?: unknown;
}
export interface RouteGuard {
    method: HttpMethodV2;
    /** Absent when the guard compares the method only: the name of the sprite is the path then. */
    path?: string;
    /** Every block of the condition. */
    blockIds: string[];
}
/** Reads `method = GET` or `<method = GET> and <path = /works>`, with either operand first. */
export declare function readRouteGuard(blocks: Readonly<Record<string, GuardBlock>>, conditionId: string): RouteGuard | null;
/** Whether a condition reads the method or the path, and so looks like it is meant to choose a route. */
export declare function comparesRoute(blocks: Readonly<Record<string, GuardBlock>>, id: string | null): boolean;
export {};
