const encoder = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0;
});
export function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function header(length) { const bytes = new Uint8Array(length); return { bytes, view: new DataView(bytes.buffer) }; }
export function makeZip(entries) {
  const chunks = [], central = []; let offset = 0, centralSize = 0;
  if (entries.length > 65535) throw new Error('Too many files.');
  const used = new Set();
  for (const [path, value] of entries) {
    if (!path || path.startsWith('/') || path.includes('\\') || path.split('/').some(p => p === '..' || p === '.') || used.has(path)) throw new Error('Unsafe or duplicate ZIP path.');
    used.add(path);
    const name = encoder.encode(path), data = typeof value === 'string' ? encoder.encode(value) : new Uint8Array(value);
    if (name.length > 65535 || data.length > 0xffffffff) throw new Error('ZIP entry is too large.');
    const crc = crc32(data), h = header(30);
    h.view.setUint32(0, 0x04034b50, true); h.view.setUint16(4, 20, true); h.view.setUint16(6, 0x0800, true);
    h.view.setUint16(12, 33, true); h.view.setUint32(14, crc, true); h.view.setUint32(18, data.length, true); h.view.setUint32(22, data.length, true); h.view.setUint16(26, name.length, true);
    chunks.push(h.bytes, name, data);
    const ch = header(46);
    ch.view.setUint32(0, 0x02014b50, true); ch.view.setUint16(4, 20, true); ch.view.setUint16(6, 20, true); ch.view.setUint16(8, 0x0800, true); ch.view.setUint16(14, 33, true);
    ch.view.setUint32(16, crc, true); ch.view.setUint32(20, data.length, true); ch.view.setUint32(24, data.length, true); ch.view.setUint16(28, name.length, true); ch.view.setUint32(42, offset, true);
    central.push(ch.bytes, name); centralSize += 46 + name.length; offset += 30 + name.length + data.length;
  }
  const end = header(22); end.view.setUint32(0, 0x06054b50, true); end.view.setUint16(8, entries.length, true); end.view.setUint16(10, entries.length, true); end.view.setUint32(12, centralSize, true); end.view.setUint32(16, offset, true);
  const all = [...chunks, ...central, end.bytes], out = new Uint8Array(offset + centralSize + 22); let p = 0; for (const c of all) { out.set(c, p); p += c.length; } return out;
}
