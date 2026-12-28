import { crc32 } from "node:zlib";

/** One file in the archive. `open` starts reading at a byte, so an interrupted read can continue. */
export type ZipEntry = { path: string; size: number; modified: Date; open: (from: number, signal: AbortSignal) => Promise<ReadableStream<Uint8Array>> };

const MAX32 = 0xffffffff;
const ATTEMPTS = 5;

const isBig = (size: number) => size >= MAX32;
const nameOf = (entry: ZipEntry) => Buffer.from(entry.path, "utf8");
const descriptorSize = (size: number) => (isBig(size) ? 24 : 16);

/** The exact time in UTC. The older field next to it has no time zone. */
function timeExtra(date: Date): Buffer {
  const out = Buffer.alloc(9);
  out.writeUInt16LE(0x5455, 0);
  out.writeUInt16LE(5, 2);
  out.writeUInt8(1, 4);
  out.writeInt32LE(Math.max(-(2 ** 31), Math.min(2 ** 31 - 1, Math.floor(date.getTime() / 1000))), 5);
  return out;
}

function bigExtra(values: number[]): Buffer {
  const out = Buffer.alloc(4 + values.length * 8);
  out.writeUInt16LE(1, 0);
  out.writeUInt16LE(values.length * 8, 2);
  values.forEach((value, i) => out.writeBigUInt64LE(BigInt(value), 4 + i * 8));
  return out;
}

function dosTime(date: Date): [number, number] {
  const year = Math.min(2107, Math.max(1980, date.getUTCFullYear()));
  return [
    (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1),
    ((year - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate(),
  ];
}

// Bit 3: the checksum follows the data. Bit 11: names are UTF-8.
const FLAGS = 0x0808;

function localHeader(entry: ZipEntry): Buffer {
  const name = nameOf(entry);
  const big = isBig(entry.size);
  const extra = Buffer.concat([...(big ? [bigExtra([entry.size, entry.size])] : []), timeExtra(entry.modified)]);
  const [time, date] = dosTime(entry.modified);
  const out = Buffer.alloc(30);
  out.writeUInt32LE(0x04034b50, 0);
  out.writeUInt16LE(big ? 45 : 20, 4);
  out.writeUInt16LE(FLAGS, 6);
  out.writeUInt16LE(time, 10);
  out.writeUInt16LE(date, 12);
  if (big) {
    out.writeUInt32LE(MAX32, 18);
    out.writeUInt32LE(MAX32, 22);
  }
  out.writeUInt16LE(name.length, 26);
  out.writeUInt16LE(extra.length, 28);
  return Buffer.concat([out, name, extra]);
}

function descriptor(size: number, crc: number): Buffer {
  const out = Buffer.alloc(descriptorSize(size));
  out.writeUInt32LE(0x08074b50, 0);
  out.writeUInt32LE(crc, 4);
  if (isBig(size)) {
    out.writeBigUInt64LE(BigInt(size), 8);
    out.writeBigUInt64LE(BigInt(size), 16);
  } else {
    out.writeUInt32LE(size, 8);
    out.writeUInt32LE(size, 12);
  }
  return out;
}

function centralHeader(entry: ZipEntry, crc: number, offset: number): Buffer {
  const name = nameOf(entry);
  const big = isBig(entry.size) || offset >= MAX32;
  const extra = Buffer.concat([...(big ? [bigExtra([entry.size, entry.size, offset])] : []), timeExtra(entry.modified)]);
  const [time, date] = dosTime(entry.modified);
  const out = Buffer.alloc(46);
  out.writeUInt32LE(0x02014b50, 0);
  out.writeUInt16LE(big ? 45 : 20, 4);
  out.writeUInt16LE(big ? 45 : 20, 6);
  out.writeUInt16LE(FLAGS, 8);
  out.writeUInt16LE(time, 12);
  out.writeUInt16LE(date, 14);
  out.writeUInt32LE(crc, 16);
  out.writeUInt32LE(big ? MAX32 : entry.size, 20);
  out.writeUInt32LE(big ? MAX32 : entry.size, 24);
  out.writeUInt16LE(name.length, 28);
  out.writeUInt16LE(extra.length, 30);
  out.writeUInt32LE(big ? MAX32 : offset, 42);
  return Buffer.concat([out, name, extra]);
}

function ending(count: number, start: number, size: number): Buffer {
  const big = count >= 0xffff || start >= MAX32 || size >= MAX32;
  const out = Buffer.alloc(22);
  out.writeUInt32LE(0x06054b50, 0);
  out.writeUInt16LE(big ? 0xffff : count, 8);
  out.writeUInt16LE(big ? 0xffff : count, 10);
  out.writeUInt32LE(big ? MAX32 : size, 12);
  out.writeUInt32LE(big ? MAX32 : start, 16);
  if (!big) return out;
  const record = Buffer.alloc(56);
  record.writeUInt32LE(0x06064b50, 0);
  record.writeBigUInt64LE(44n, 4);
  record.writeUInt16LE(45, 12);
  record.writeUInt16LE(45, 14);
  record.writeBigUInt64LE(BigInt(count), 24);
  record.writeBigUInt64LE(BigInt(count), 32);
  record.writeBigUInt64LE(BigInt(size), 40);
  record.writeBigUInt64LE(BigInt(start), 48);
  const locator = Buffer.alloc(20);
  locator.writeUInt32LE(0x07064b50, 0);
  locator.writeBigUInt64LE(BigInt(start + size), 8);
  locator.writeUInt32LE(1, 16);
  return Buffer.concat([record, locator, out]);
}

/** The size of the whole archive, known before anything is read, so browsers can show progress. */
export function zipSize(entries: ZipEntry[]): number {
  let offset = 0, central = 0;
  for (const entry of entries) {
    central += centralHeader(entry, 0, offset).length;
    offset += localHeader(entry).length + entry.size + descriptorSize(entry.size);
  }
  return offset + central + ending(entries.length, offset, central).length;
}

/** Reads a file completely, and continues where it stopped when the connection drops. */
async function* contents(entry: ZipEntry, signal: AbortSignal): AsyncGenerator<Uint8Array> {
  let received = 0;
  for (let attempt = 1; received < entry.size; attempt++) {
    try {
      const reader = (await entry.open(received, signal)).getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          received += value.length;
          if (received > entry.size) throw new Error("more data than expected");
          attempt = 1;
          yield value;
        }
      } finally {
        reader.cancel().catch(() => {});
      }
      if (received < entry.size) throw new Error("the connection ended early");
    } catch (error) {
      if (signal.aborted || received > entry.size || attempt >= ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
}

/** Writes the archive piece by piece. Photos and videos are already compressed, so they are stored as they are. */
export async function* zip(entries: ZipEntry[], signal: AbortSignal): AsyncGenerator<Uint8Array> {
  const central: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const header = localHeader(entry);
    yield header;
    let crc = 0;
    for await (const chunk of contents(entry, signal)) {
      crc = crc32(chunk, crc);
      yield chunk;
    }
    yield descriptor(entry.size, crc);
    central.push(centralHeader(entry, crc, offset));
    offset += header.length + entry.size + descriptorSize(entry.size);
  }
  const directory = Buffer.concat(central);
  yield directory;
  yield ending(entries.length, offset, directory.length);
}
