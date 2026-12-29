/** SHA-256 with the Web Crypto API, which browsers and Node.js share. */
export async function sha256(data) {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}
export function hex(bytes) {
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
export function base64(bytes) {
    return btoa(String.fromCharCode(...bytes));
}
//# sourceMappingURL=digest.js.map