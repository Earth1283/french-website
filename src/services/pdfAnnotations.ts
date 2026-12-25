import type { NormalizedPoint, NormalizedRect } from '../utils/pdfCoordinates';
import type { ReadingFile } from './readingLibrary';
import type { RemotePdf } from './textbooks';

export type AnnotationColor = 'amber' | 'sage' | 'coral' | 'sky';

export const ANNOTATION_COLOR_KEYS: AnnotationColor[] = ['amber', 'sage', 'coral', 'sky'];

export const ANNOTATION_COLORS: Record<AnnotationColor, { label: string; fill: string; stroke: string; rgb: [number, number, number] }> = {
  amber: { label: 'Amber', fill: '#f4cf63', stroke: '#b88b15', rgb: [0.957, 0.812, 0.388] },
  sage: { label: 'Sage', fill: '#8fd1a8', stroke: '#2f7a50', rgb: [0.561, 0.820, 0.659] },
  coral: { label: 'Coral', fill: '#f29f8f', stroke: '#b44835', rgb: [0.949, 0.624, 0.561] },
  sky: { label: 'Sky', fill: '#8ec2f2', stroke: '#2d6ea8', rgb: [0.557, 0.761, 0.949] },
};

export interface HighlightAnnotation {
  id: string;
  kind: 'highlight';
  page: number;
  color: AnnotationColor;
  rects: NormalizedRect[];
  quote?: string;
  note?: string;
  createdAt: number;
}

export interface NoteAnnotation {
  id: string;
  kind: 'note';
  page: number;
  color: AnnotationColor;
  x: number;
  y: number;
  note: string;
  createdAt: number;
}

export interface InkAnnotation {
  id: string;
  kind: 'ink';
  page: number;
  color: AnnotationColor | 'ink';
  width: number;
  points: NormalizedPoint[];
  createdAt: number;
}

export type PdfAnnotation = HighlightAnnotation | NoteAnnotation | InkAnnotation;

export interface PdfDocumentAnnotations {
  docKey: string;
  bookmarks: number[];
  items: PdfAnnotation[];
  updatedAt: number;
}

export function createAnnotationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'ann-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export function emptyAnnotations(docKey: string): PdfDocumentAnnotations {
  return { docKey, bookmarks: [], items: [], updatedAt: 0 };
}

export function getDocAnnotationKey(entry: ReadingFile | RemotePdf): string {
  if ('file' in entry) return 'local:' + entry.id;
  return 'remote:' + entry.path;
}

const memoryFallback = new Map<string, PdfDocumentAnnotations>();
let database: Promise<IDBDatabase> | undefined;

function openAnnotationsDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('bonjour-pdf-annotations', 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('documents')) {
        request.result.createObjectStore('documents', { keyPath: 'docKey' });
      }
    };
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

function readLocalFallback(docKey: string): PdfDocumentAnnotations {
  try {
    const raw = localStorage.getItem('pdf-ann:' + docKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PdfDocumentAnnotations>;
      return {
        docKey,
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
        items: Array.isArray(parsed.items) ? parsed.items : [],
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
      };
    }
  } catch { /* Optional storage fallback. */ }
  return memoryFallback.get(docKey) ?? emptyAnnotations(docKey);
}

function writeLocalFallback(data: PdfDocumentAnnotations): void {
  memoryFallback.set(data.docKey, data);
  try {
    localStorage.setItem('pdf-ann:' + data.docKey, JSON.stringify(data));
  } catch { /* Keep in-memory copy when storage is unavailable. */ }
}

export async function loadPdfAnnotations(docKey: string): Promise<PdfDocumentAnnotations> {
  try {
    const db = await openAnnotationsDb();
    const record = await new Promise<PdfDocumentAnnotations | undefined>((resolve, reject) => {
      const tx = db.transaction('documents', 'readonly');
      const req = tx.objectStore('documents').get(docKey);
      tx.oncomplete = () => resolve(req.result as PdfDocumentAnnotations | undefined);
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
    if (record) {
      return {
        docKey,
        bookmarks: Array.isArray(record.bookmarks) ? record.bookmarks : [],
        items: Array.isArray(record.items) ? record.items : [],
        updatedAt: typeof record.updatedAt === 'number' ? record.updatedAt : 0,
      };
    }
    return readLocalFallback(docKey);
  } catch {
    return readLocalFallback(docKey);
  }
}

export async function savePdfAnnotations(data: PdfDocumentAnnotations): Promise<void> {
  const normalized: PdfDocumentAnnotations = {
    ...data,
    bookmarks: [...new Set(data.bookmarks)].sort((a, b) => a - b),
    updatedAt: Date.now(),
  };
  try {
    const db = await openAnnotationsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('documents', 'readwrite');
      tx.objectStore('documents').put(normalized);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    writeLocalFallback(normalized);
  }
}

export function formatAnnotationsMarkdown(title: string, data: PdfDocumentAnnotations): string {
  const lines: string[] = [`# ${title} - Study Notes`, ''];
  const bookmarks = [...new Set(data.bookmarks)].sort((a, b) => a - b);
  if (bookmarks.length) {
    lines.push(`**Bookmarked pages:** ${bookmarks.map(p => `p. ${p}`).join(', ')}`, '');
  }

  const byPage = new Map<number, PdfAnnotation[]>();
  for (const item of data.items) {
    if (item.kind === 'ink') continue;
    const list = byPage.get(item.page) ?? [];
    list.push(item);
    byPage.set(item.page, list);
  }
  for (const p of bookmarks) {
    if (!byPage.has(p)) byPage.set(p, []);
  }

  const pages = [...byPage.keys()].sort((a, b) => a - b);
  if (!pages.length) {
    lines.push('_No highlights, notes, or bookmarks yet._', '');
    return lines.join('\n');
  }

  for (const page of pages) {
    const isBookmarked = bookmarks.includes(page);
    lines.push(`## Page ${page}${isBookmarked ? ' (Bookmarked)' : ''}`, '');
    const pageItems = (byPage.get(page) ?? []).sort((a, b) => a.createdAt - b.createdAt);
    if (!pageItems.length) {
      lines.push('_Bookmarked page._', '');
      continue;
    }
    for (const item of pageItems) {
      if (item.kind === 'ink') continue;
      const colorName = ANNOTATION_COLORS[item.color].label;
      if (item.kind === 'highlight') {
        if (item.quote?.trim()) {
          const quoted = item.quote.trim().replace(/\n+/g, '\n> ');
          lines.push(`> « ${quoted} »`);
          lines.push(`> - _${colorName} highlight_`);
          lines.push('');
        } else {
          lines.push(`- **${colorName} area highlight**`);
        }
        if (item.note?.trim()) {
          lines.push(`  Note: ${item.note.trim()}`, '');
        }
      } else if (item.kind === 'note') {
        lines.push(`- **Note (${colorName}):** ${item.note.trim() || '(empty note)'}`);
        lines.push('');
      }
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}

function sanitizeNotesFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'document';
}

export function downloadMarkdownNotes(title: string, annotations: PdfDocumentAnnotations): void {
  const md = formatAnnotationsMarkdown(title, annotations);
  const url = URL.createObjectURL(new Blob([md], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = sanitizeNotesFilename(title) + ' - notes.md';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
