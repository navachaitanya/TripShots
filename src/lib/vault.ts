/**
 * Keeps chosen files in the browser's own storage until they are uploaded. Phones can take back access to a chosen
 * file when the screen is locked or the browser is closed. A copy here still works, even after the page is reloaded.
 * Everything is best effort: without storage, uploads read the chosen file directly.
 */
export type StoredUpload = {
  key: string;
  tab: string;
  name: string;
  size: number;
  type: string;
  lastModified: number;
  folder: { id: string; name: string };
  trip: { id: string; name: string };
  ticket?: string;
  /** All pieces are stored. */
  complete: boolean;
  addedAt: number;
};

export const PIECE = 8 * 1024 * 1024;
const SPARE = 300e6;
let opening: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
  return (opening ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open("tripshots-uploads", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("uploads", { keyPath: "key" });
        request.result.createObjectStore("pieces");
      };
      request.onsuccess = () => {
        // Phones can close the database in the background. Open it again next time.
        request.result.onclose = () => { opening = null; };
        resolve(request.result);
      };
      request.onerror = request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  }));
}

async function act<T>(store: "uploads" | "pieces", mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const db = await open();
  if (!db) throw new Error("no storage");
  return new Promise((resolve, reject) => {
    let transaction: IDBTransaction;
    try {
      transaction = db.transaction(store, mode);
    } catch (error) {
      opening = null;
      return reject(error);
    }
    const request = run(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error ?? request.error);
  });
}

const pieces = (key: string) => IDBKeyRange.bound([key, 0], [key, Number.MAX_SAFE_INTEGER]);

export const saveUpload = (upload: StoredUpload) => act("uploads", "readwrite", (s) => s.put(upload)).then(() => true, () => false);
export const allUploads = () => act<StoredUpload[]>("uploads", "readonly", (s) => s.getAll()).then((found) => found ?? [], () => []);

export async function forgetUpload(key: string): Promise<void> {
  await act("uploads", "readwrite", (s) => s.delete(key)).catch(() => {});
  await act("pieces", "readwrite", (s) => s.delete(pieces(key))).catch(() => {});
}

/** Whether a file of this size still fits. */
export async function hasRoom(size: number): Promise<boolean> {
  const { quota, usage } = (await navigator.storage?.estimate?.().catch(() => null)) ?? {};
  return quota === undefined || usage === undefined || quota - usage > size + SPARE;
}

export const storePiece = (key: string, index: number, data: ArrayBuffer) => act("pieces", "readwrite", (s) => s.put(data, [key, index]));

/** Reads a part of a stored file, or returns null when some of it is not stored. */
export async function readStored(key: string, from: number, to: number): Promise<ArrayBuffer | null> {
  const out = new Uint8Array(to - from);
  for (let index = Math.floor(from / PIECE); index * PIECE < to; index++) {
    const piece = await act<ArrayBuffer>("pieces", "readonly", (s) => s.get([key, index])).catch(() => undefined);
    if (!piece) return null;
    const start = index * PIECE;
    const part = new Uint8Array(piece).subarray(Math.max(0, from - start), Math.max(0, to - start));
    out.set(part, Math.max(0, start - from));
  }
  return out.buffer;
}
