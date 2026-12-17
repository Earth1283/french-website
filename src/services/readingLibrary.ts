export type ReadingFormat = 'pdf' | 'epub';

export interface ReadingFile {
  id: string;
  title: string;
  format: ReadingFormat;
  file: File;
  position: number;
  opened: number;
}

export const MAX_READING_FILE_MB = 100;

let database: Promise<IDBDatabase> | undefined;

function openLibrary() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('bonjour-reading', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('documents', { keyPath: 'id' });
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        database = undefined;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch(error => {
    database = undefined;
    throw error;
  });
  return database;
}

async function libraryTransaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openLibrary();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('documents', mode);
    const request = run(transaction.objectStore('documents'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function listReadingFiles(): Promise<ReadingFile[]> {
  const files = await libraryTransaction('readonly', store => store.getAll());
  return files.sort((a, b) => b.opened - a.opened);
}

export function getReadingFile(id: string): Promise<ReadingFile | undefined> {
  return libraryTransaction('readonly', store => store.get(id));
}

export function addReadingFile(file: File, format: ReadingFormat, title: string): Promise<ReadingFile> {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  const entry: ReadingFile = { id, file, format, title, position: 1, opened: Date.now() };
  return libraryTransaction('readwrite', store => store.add(entry)).then(() => entry);
}

export function removeReadingFile(id: string) {
  return libraryTransaction('readwrite', store => store.delete(id));
}

export function saveReadingPosition(id: string, position: number) {
  return libraryTransaction('readwrite', store => {
    const request = store.get(id);
    request.onsuccess = () => {
      const entry: ReadingFile | undefined = request.result;
      if (entry) store.put({ ...entry, position, opened: Date.now() });
    };
    return request;
  });
}
