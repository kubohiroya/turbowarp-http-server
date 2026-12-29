/** SHA-256 with the Web Crypto API, which browsers and Node.js share. */
export declare function sha256(data: string | Uint8Array): Promise<Uint8Array>;
export declare function hex(bytes: Uint8Array): string;
export declare function base64(bytes: Uint8Array): string;
