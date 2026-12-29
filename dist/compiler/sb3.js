import { crc32, inflateRawSync } from 'node:zlib';
const END_RECORD = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const FILE_ENTRY = 0x04034b50;
const MAX_COMMENT_BYTES = 0xffff;
/** Extensions are embedded in project.json, so it is far larger than the blocks alone. */
export const MAX_PROJECT_JSON_BYTES = 64 * 1024 * 1024;
/** Reads project.json out of an SB3 file, which is a ZIP archive. */
export function readSb3Project(archive, maxBytes = MAX_PROJECT_JSON_BYTES) {
    const zip = Buffer.from(archive.buffer, archive.byteOffset, archive.byteLength);
    try {
        return readEntry(zip, 'project.json', maxBytes);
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
function readEntry(zip, name, maxBytes) {
    const end = findEndRecord(zip);
    let offset = zip.readUInt32LE(end + 16);
    const count = zip.readUInt16LE(end + 10);
    for (let index = 0; index < count; index += 1) {
        if (zip.readUInt32LE(offset) !== DIRECTORY_ENTRY)
            throw new Sb3Error('The file is damaged.');
        const nameLength = zip.readUInt16LE(offset + 28);
        if (zip.toString('utf8', offset + 46, offset + 46 + nameLength) === name)
            return readFileAt(zip, offset, maxBytes);
        offset += 46 + nameLength + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32);
    }
    throw new Sb3Error(`It has no ${name}.`);
}
function readFileAt(zip, directory, maxBytes) {
    if ((zip.readUInt16LE(directory + 8) & 1) !== 0)
        throw new Sb3Error('It is encrypted.');
    const method = zip.readUInt16LE(directory + 10);
    const checksum = zip.readUInt32LE(directory + 16);
    const compressedSize = zip.readUInt32LE(directory + 20);
    const size = zip.readUInt32LE(directory + 24);
    const local = zip.readUInt32LE(directory + 42);
    if (size > maxBytes)
        throw new Sb3Error(`project.json is ${size} bytes; the limit is ${maxBytes}.`);
    if (zip.readUInt32LE(local) !== FILE_ENTRY)
        throw new Sb3Error('The file is damaged.');
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const stored = zip.subarray(start, start + compressedSize);
    if (method !== 0 && method !== 8)
        throw new Sb3Error('It uses an unsupported compression method.');
    // The size in the directory is only a claim, so the output is bounded as well.
    const data = method === 0 ? stored : inflateRawSync(stored, { maxOutputLength: Math.max(size, 1) });
    if (data.length !== size || crc32(data) !== checksum)
        throw new Sb3Error('The file is damaged.');
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
}
function findEndRecord(zip) {
    for (let offset = zip.length - 22; offset >= Math.max(0, zip.length - 22 - MAX_COMMENT_BYTES); offset -= 1) {
        if (zip.readUInt32LE(offset) === END_RECORD)
            return offset;
    }
    throw new Sb3Error('It is not a ZIP archive.');
}
//# sourceMappingURL=sb3.js.map