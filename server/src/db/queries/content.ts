import { randomUUID } from 'node:crypto';
import { db, prepare } from '../connection.js';
import { readReadingPages, removeReadingPages, writeReadingPages } from '../../lib/contentFiles.js';
import type { StoredAudio, UploadedAudio } from '../../lib/listeningAudio.js';
import { copyAudioFile, removeMediaFile, writeAudioFile } from '../../lib/mediaFiles.js';
import type { ContentBody } from '../../lib/validation.js';

export interface ContentRow {
  id: string;
  teacher_id: string;
  kind: 'lesson' | 'quiz' | 'reading' | 'listening' | 'writing';
  title: string;
  subtitle: string;
  body_json: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

// Reading content's page text is never written into body_json — only a
// small manifest (page count, xp, gradability, optional document ref, comprehension questions) is.
// The pages themselves live as files on disk (see contentFiles.ts) and are read back in by
// hydrateContentBody. Other content kinds store their full body as-is.
function bodyToStoredJson(body: ContentBody): string {
  if (body.kind === 'reading') {
    return JSON.stringify({
      kind: 'reading',
      xpReward: body.xpReward,
      gradable: body.gradable,
      pageCount: body.pages.length,
      ...(body.document ? { document: body.document } : {}),
      questions: body.questions,
    });
  }
  return JSON.stringify(body);
}

// The row, page files, and audio file pointer change together.
export function createContent(
  teacherId: string,
  title: string,
  subtitle: string,
  body: ContentBody,
  audio?: UploadedAudio | StoredAudio,
): ContentRow {
  const id = randomUUID();
  let newAudio: { filePath: string; byteSize: number; mimeType: string } | undefined;
  if (audio) {
    if ('bytes' in audio) {
      const written = writeAudioFile(audio.bytes, audio.mime_type);
      newAudio = { ...written, mimeType: audio.mime_type };
    } else {
      const copied = copyAudioFile(audio.file_path, audio.mime_type);
      newAudio = { ...copied, mimeType: audio.mime_type };
    }
  }
  try {
    db.transaction(() => {
      prepare(
        'INSERT INTO content_items (id, teacher_id, kind, title, subtitle, body_json) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(id, teacherId, body.kind, title, subtitle, bodyToStoredJson(body));
      if (body.kind === 'reading' && body.pages.length > 0) writeReadingPages(id, body.pages);
      if (newAudio) {
        prepare(
          `INSERT INTO content_audio (content_id, mime_type, file_path, byte_size) VALUES (?, ?, ?, ?)
           ON CONFLICT(content_id) DO UPDATE SET mime_type = excluded.mime_type, file_path = excluded.file_path, byte_size = excluded.byte_size`
        ).run(id, newAudio.mimeType, newAudio.filePath, newAudio.byteSize);
      }
    })();
  } catch (err) {
    if (newAudio) removeMediaFile(newAudio.filePath);
    throw err;
  }
  return getContentById(id)!;
}

// Reconstructs the full content body a client needs to render/edit,
// reading reading-kind page text off disk.
export function hydrateContentBody(row: ContentRow): ContentBody {
  const parsed = JSON.parse(row.body_json) as ContentBody;
  if (parsed.kind === 'reading') {
    return { ...parsed, pages: readReadingPages(row.id), questions: parsed.questions ?? [] };
  }
  return parsed;
}

export function listContentByTeacher(teacherId: string): ContentRow[] {
  return prepare(
    `SELECT DISTINCT ci.*
     FROM content_items ci
     LEFT JOIN assignments a ON a.content_id = ci.id
     LEFT JOIN class_teachers ct ON ct.class_id = a.class_id AND ct.teacher_id = @teacherId
     WHERE ci.deleted_at IS NULL
       AND (ci.teacher_id = @teacherId OR ct.teacher_id IS NOT NULL)
     ORDER BY ci.updated_at DESC`
  ).all({ teacherId }) as ContentRow[];
}

export function canTeacherAccessContent(teacherId: string, contentId: string): boolean {
  const row = prepare(
    `SELECT 1
     FROM content_items ci
     LEFT JOIN assignments a ON a.content_id = ci.id
     LEFT JOIN class_teachers ct ON ct.class_id = a.class_id AND ct.teacher_id = @teacherId
     WHERE ci.id = @contentId
       AND ci.deleted_at IS NULL
       AND (ci.teacher_id = @teacherId OR ct.teacher_id IS NOT NULL)
     LIMIT 1`
  ).get({ teacherId, contentId });
  return !!row;
}

export function getContentById(id: string): ContentRow | undefined {
  return prepare('SELECT * FROM content_items WHERE id = ?').get(id) as ContentRow | undefined;
}

export function updateContent(
  id: string,
  fields: { title?: string; subtitle?: string; body?: ContentBody },
  audio?: UploadedAudio,
): ContentRow | undefined {
  const previousAudio = prepare('SELECT file_path FROM content_audio WHERE content_id = ?').get(id) as { file_path: string } | undefined;
  let writtenAudio: { filePath: string; byteSize: number; mimeType: string } | undefined;
  if (audio) {
    writtenAudio = { ...writeAudioFile(audio.bytes, audio.mime_type), mimeType: audio.mime_type };
  }
  const removingAudio = !audio && fields.body !== undefined && (fields.body.kind !== 'listening' || !fields.body.audio);

  try {
    db.transaction(() => {
      if (fields.title !== undefined) {
        prepare('UPDATE content_items SET title = ? WHERE id = ?').run(fields.title, id);
      }
      if (fields.subtitle !== undefined) {
        prepare('UPDATE content_items SET subtitle = ? WHERE id = ?').run(fields.subtitle, id);
      }
      prepare("UPDATE content_items SET updated_at = datetime('now') WHERE id = ?").run(id);
      if (fields.body !== undefined) {
        prepare('UPDATE content_items SET kind = ?, body_json = ? WHERE id = ?').run(
          fields.body.kind,
          bodyToStoredJson(fields.body),
          id
        );
        if (writtenAudio) {
          prepare(
            `INSERT INTO content_audio (content_id, mime_type, file_path, byte_size) VALUES (?, ?, ?, ?)
             ON CONFLICT(content_id) DO UPDATE SET mime_type = excluded.mime_type, file_path = excluded.file_path, byte_size = excluded.byte_size`
          ).run(id, writtenAudio.mimeType, writtenAudio.filePath, writtenAudio.byteSize);
        } else if (removingAudio) {
          prepare('DELETE FROM content_audio WHERE content_id = ?').run(id);
        }
        if (fields.body.kind === 'reading' && fields.body.pages.length > 0) writeReadingPages(id, fields.body.pages);
        else removeReadingPages(id);
      }
    })();
  } catch (err) {
    if (writtenAudio) removeMediaFile(writtenAudio.filePath);
    throw err;
  }

  if ((writtenAudio || removingAudio) && previousAudio?.file_path) {
    removeMediaFile(previousAudio.file_path);
  }
  return getContentById(id);
}

export function getContentAudio(id: string): StoredAudio | undefined {
  return prepare('SELECT mime_type, file_path, byte_size FROM content_audio WHERE content_id = ?').get(id) as StoredAudio | undefined;
}

export function deleteContent(id: string): void {
  prepare("UPDATE content_items SET deleted_at = datetime('now') WHERE id = ?").run(id);
}
