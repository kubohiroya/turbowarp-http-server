/**
 * The paths of the request hat with a method and a path. The extension and the compiler share these rules,
 * so that a project answers the same requests in TurboWarp and after conversion.
 */
export declare const ANY_METHOD = "ALL";
export declare const ROUTE_METHODS: readonly ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "ALL"];
export type RouteMethod = (typeof ROUTE_METHODS)[number];
interface RouteSegment {
    parameter: boolean;
    /** The name of a parameter, or the text to match. */
    value: string;
}
export interface HttpRoute {
    method: RouteMethod;
    path: string;
    segments: readonly RouteSegment[];
}
/** Returns null when the method or the path cannot be served. */
export declare function parseHttpRoute(method: string, path: string): HttpRoute | null;
/** Returns the path parameters when the route serves the request, and null otherwise. */
export declare function matchHttpRoute(route: HttpRoute, method: string, pathname: string): Record<string, string> | null;
/**
 * Orders routes so that the first match is the most specific one: fixed text before a parameter,
 * from left to right, and then one method before any method.
 */
export declare function compareHttpRoutes(left: HttpRoute, right: HttpRoute): number;
/** Equal for two routes that serve exactly the same requests, whatever their parameters are called. */
export declare function httpRouteKey({ method, segments }: HttpRoute): string;
export {};
