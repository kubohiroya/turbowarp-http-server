/**
 * The paths of the request hat with a method and a path. The extension and the compiler share these rules,
 * so that a project answers the same requests in TurboWarp and after conversion.
 */
export const ANY_METHOD = 'ALL';
export const ROUTE_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', ANY_METHOD];
const PARAMETER = /^:[\p{L}_][\p{L}\p{N}_]*$/u;
/** Either has a meaning in a URL or a router, or never reaches a server as written. */
const RESERVED = /[:*?#%{}\\]|\p{Cc}/u;
/** Returns null when the method or the path cannot be served. */
export function parseHttpRoute(method, path) {
    if (!isRouteMethod(method))
        return null;
    const trimmed = path.trim().normalize('NFC');
    const absolute = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    const segments = [];
    const names = new Set();
    for (const text of absolute.slice(1).split('/')) {
        if (PARAMETER.test(text)) {
            const value = text.slice(1);
            if (names.has(value))
                return null;
            names.add(value);
            segments.push({ parameter: true, value });
        }
        else {
            if (RESERVED.test(text) || text === '.' || text === '..')
                return null;
            segments.push({ parameter: false, value: text });
        }
    }
    return { method, path: absolute, segments };
}
/** Returns the path parameters when the route serves the request, and null otherwise. */
export function matchHttpRoute(route, method, pathname) {
    // Like the generated application, answer HEAD with the script for GET.
    const requested = method.toUpperCase() === 'HEAD' ? 'GET' : method.toUpperCase();
    if (route.method !== ANY_METHOD && route.method !== requested)
        return null;
    const segments = decodePath(pathname).slice(1).split('/');
    if (segments.length !== route.segments.length)
        return null;
    const parameters = [];
    for (const [index, { parameter, value }] of route.segments.entries()) {
        const segment = segments[index] ?? '';
        if (!parameter) {
            if (segment !== value)
                return null;
        }
        else {
            if (segment === '')
                return null;
            parameters.push([value, decode(segment, decodeURIComponent)]);
        }
    }
    return Object.fromEntries(parameters);
}
/**
 * Orders routes so that the first match is the most specific one: fixed text before a parameter,
 * from left to right, and then one method before any method.
 */
export function compareHttpRoutes(left, right) {
    // Paths of different lengths never serve the same request, but sorting needs a consistent order.
    if (left.segments.length !== right.segments.length)
        return left.segments.length - right.segments.length;
    for (const [index, { parameter }] of left.segments.entries()) {
        const difference = Number(parameter) - Number(right.segments[index]?.parameter);
        if (difference !== 0)
            return difference;
    }
    return Number(left.method === ANY_METHOD) - Number(right.method === ANY_METHOD);
}
/** Equal for two routes that serve exactly the same requests, whatever their parameters are called. */
export function httpRouteKey({ method, segments }) {
    return `${method} /${segments.map(({ parameter, value }) => (parameter ? ':' : value)).join('/')}`;
}
function isRouteMethod(value) {
    return ROUTE_METHODS.includes(value);
}
/** Decodes a path as the router of the generated application does: `%2F` and `%25` stay encoded. */
function decodePath(pathname) {
    return decode(pathname.replace(/%25/gu, '%2525'), decodeURI);
}
function decode(value, decoder) {
    try {
        return decoder(value);
    }
    catch {
        return value.replace(/(?:%[0-9a-f]{2})+/giu, (encoded) => {
            try {
                return decoder(encoded);
            }
            catch {
                return encoded;
            }
        });
    }
}
//# sourceMappingURL=http-routes.js.map