import { randomUUID } from 'node:crypto';
import { db, prepare } from '../connection.js';
import { readReadingPages, removeReadingPages, writeReadingPages } from '../../lib/contentFiles.js';
import type { StoredAudio } from '../../lib/listeningAudio.js';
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
// small manifest (page count, xp, gradability, comprehension questions) is. The pages themselves
// live as files on disk (see contentFiles.ts) and are read back in by
// hydrateContentBody. Other content kinds store their full body as-is.
function bodyToStoredJson(body: ContentBody): string {
  if (body.kind === 'reading') {
    return JSON.stringify({
      kind: 'reading',
      xpReward: body.xpReward,
      gradable: body.gradable,
      pageCount: body.pages.length,
      questions: body.questions,
    });
  }
  return JSON.stringify(body);
}

// The row and the page files change together: the file swap is the last step
// inside the transaction, so if it throws the row is rolled back with it.
export function createContent(
  teacherId: string,
  title: string,
  subtitle: string,
  body: ContentBody,
  audio?: StoredAudio,
): ContentRow {
  const id = randomUUID();
  db.transaction(() => {
    prepare(
      'INSERT INTO content_items (id, teacher_id, kind, title, subtitle, body_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, teacherId, body.kind, title, subtitle, bodyToStoredJson(body));
    if (body.kind === 'reading') writeReadingPages(id, body.pages);
    if (audio) putContentAudio(id, audio);
  })();
  return getContentById(id)!;
}

// Reconstructs the full content body a client needs to render/edit,
// reading reading-kind page text off disk. Use this instead of
// JSON.parse(row.body_json) anywhere the actual body (not just metadata) is
// needed — the raw row's body_json only has a manifest for reading content.
export function hydrateContentBody(row: ContentRow): ContentBody {
  const parsed = JSON.parse(row.body_json) as ContentBody;
  if (parsed.kind === 'reading') {
    return { ...parsed, pages: readReadingPages(row.id), questions: parsed.questions ?? [] };
  }
  return parsed;
}

// Excludes soft-deleted content — this is the "content library" listing.
// Includes content created by the teacher OR assigned to a class they co-teach.
// Historical assignments/results still resolve deleted content via
// getContentById directly, so deleting content never breaks past attempts.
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
  audio?: StoredAudio,
): ContentRow | undefined {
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
      if (audio) putContentAudio(id, audio);
      else if (fields.body.kind !== 'listening' || !fields.body.audio) {
        prepare('DELETE FROM content_audio WHERE content_id = ?').run(id);
      }
      if (fields.body.kind === 'reading') writeReadingPages(id, fields.body.pages);
      else removeReadingPages(id);
    }
  })();
  return getContentById(id);
}

export function getContentAudio(id: string): StoredAudio | undefined {
  return prepare('SELECT mime_type, bytes FROM content_audio WHERE content_id = ?').get(id) as StoredAudio | undefined;
}

function putContentAudio(id: string, audio: StoredAudio) {
  prepare(`INSERT INTO content_audio (content_id, mime_type, bytes) VALUES (?, ?, ?)
    ON CONFLICT(content_id) DO UPDATE SET mime_type = excluded.mime_type, bytes = excluded.bytes`)
    .run(id, audio.mime_type, audio.bytes);
}

// Soft delete — content that's already been assigned may have attempt
// history depending on it (via ON DELETE CASCADE from assignments), so a
// hard delete would silently destroy students' completed work.
export function deleteContent(id: string): void {
  prepare("UPDATE content_items SET deleted_at = datetime('now') WHERE id = ?").run(id);
}
