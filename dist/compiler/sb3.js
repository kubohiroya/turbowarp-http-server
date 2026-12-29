const END_RECORD = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const FILE_ENTRY = 0x04034b50;
const MAX_COMMENT_BYTES = 0xffff;
/** Extensions are embedded in project.json, so it is far larger than the blocks alone. */
export const MAX_PROJECT_JSON_BYTES = 64 * 1024 * 1024;
/** Reads project.json out of an SB3 file, which is a ZIP archive. */
export async function readSb3Project(archive, maxBytes = MAX_PROJECT_JSON_BYTES) {
    try {
        return await readEntry(archive, 'project.json', maxBytes);
    }
    catch (error) {
        if (error instanceof Sb3Error)
            throw error;
        // A length or an offset in a damaged file points outside of it.
        throw new Sb3Error('The file is damaged.', error);
    }
}
export class Sb3Error extends Error {
    constructor(message, cause) {
        super(`The SB3 file cannot be read. ${message}`);
        this.cause = cause;
        this.name = 'Sb3Error';
    }
}
async function readEntry(zip, name, maxBytes) {
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const end = findEndRecord(view);
    let offset = view.getUint32(end + 16, true);
    const count = view.getUint16(end + 10, true);
    for (let index = 0; index < count; index += 1) {
        if (view.getUint32(offset, true) !== DIRECTORY_ENTRY)
            throw new Sb3Error('The file is damaged.');
        const nameLength = view.getUint16(offset + 28, true);
        const entryName = new TextDecoder().decode(zip.subarray(offset + 46, offset + 46 + nameLength));
        if (entryName === name)
            return readFileAt(zip, view, offset, maxBytes);
        offset += 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
    }
    throw new Sb3Error(`It has no ${name}.`);
}
async function readFileAt(zip, view, directory, maxBytes) {
    if ((view.getUint16(directory + 8, true) & 1) !== 0)
        throw new Sb3Error('It is encrypted.');
    const method = view.getUint16(directory + 10, true);
    const checksum = view.getUint32(directory + 16, true);
    const compressedSize = view.getUint32(directory + 20, true);
    const size = view.getUint32(directory + 24, true);
    const local = view.getUint32(directory + 42, true);
    if (size > maxBytes)
        throw new Sb3Error(`project.json is ${size} bytes; the limit is ${maxBytes}.`);
    if (view.getUint32(local, true) !== FILE_ENTRY)
        throw new Sb3Error('The file is damaged.');
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const stored = zip.subarray(start, start + compressedSize);
    if (method !== 0 && method !== 8)
        throw new Sb3Error('It uses an unsupported compression method.');
    const data = method === 0 ? stored : await inflate(stored, size);
    if (data.length !== size || crc32(data) !== checksum)
        throw new Sb3Error('The file is damaged.');
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
}
/** Expands to exactly `size` bytes. The size in the directory is only a claim, so the output is bounded. */
async function inflate(stored, size) {
    const input = new Blob([stored]).stream();
    const reader = input.pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const data = new Uint8Array(size);
    let length = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        if (length + value.length > size) {
            await reader.cancel();
            throw new Sb3Error('The file is damaged.');
        }
        data.set(value, length);
        length += value.length;
    }
    if (length !== size)
        throw new Sb3Error('The file is damaged.');
    return data;
}
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1)
        value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
    return value;
});
function crc32(data) {
    let value = 0xffffffff;
    for (const byte of data)
        value = (value >>> 8) ^ CRC_TABLE[(value ^ byte) & 0xff];
    return (value ^ 0xffffffff) >>> 0;
}
function findEndRecord(view) {
    const last = view.byteLength - 22;
    for (let offset = last; offset >= Math.max(0, last - MAX_COMMENT_BYTES); offset -= 1) {
        if (view.getUint32(offset, true) === END_RECORD)
            return offset;
    }
    throw new Sb3Error('It is not a ZIP archive.');
}
//# sourceMappingURL=sb3.js.map