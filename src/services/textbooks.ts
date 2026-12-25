import { classroomApi } from './classroom';
import type { ReadingFile, ReadingFormat } from './readingLibrary';

export type TextbookKind = 'textbook' | 'reading';

export interface Textbook {
  id: string;
  title: string;
  classId: string;
  className: string;
  format: ReadingFormat;
  kind: TextbookKind;
  size: number;
}

export interface RemotePdf {
  title: string;
  format: 'pdf';
  position: number;
  size: number;
  path: string;
}

export async function listTextbooks(role: string) {
  return (await classroomApi.get<{ books: Textbook[] }>('/api/' + role + '/textbooks')).books;
}

export async function openTextbook(
  id: string,
  role: string,
  key: string,
  signal: AbortSignal,
  defaultPage = 1,
): Promise<ReadingFile | RemotePdf> {
  const book = (await listTextbooks(role)).find(item => item.id === id);
  if (!book || signal.aborted) throw new Error('Textbook unavailable');
  let position = defaultPage;
  try {
    const saved = Number(localStorage.getItem(key));
    if (Number.isSafeInteger(saved) && saved > 0) position = saved;
  } catch { /* Storage is optional. */ }
  const path = '/api/' + role + '/textbooks/' + id + '/file';
  if (book.format === 'pdf') return { ...book, format: 'pdf', path, position };
  const data = await classroomApi.textbookBytes(path, signal);
  const file = new File([data], book.title + '.epub', { type: 'application/epub+zip' });
  return { ...book, file, position, opened: Date.now() };
}
