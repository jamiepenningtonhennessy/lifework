export type ZipEntry = [string, string | Uint8Array];
export function crc32(bytes: Uint8Array): number;
export function makeZip(entries: ZipEntry[]): Uint8Array<ArrayBuffer>;
