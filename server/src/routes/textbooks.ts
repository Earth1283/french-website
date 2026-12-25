import { randomUUID } from 'node:crypto';
import { Router, raw } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { prepare } from '../db/connection.js';
import { getTeacherClassRole } from '../db/queries/classes.js';
import {
  appendStagedChunk,
  createStagedUpload,
  finalizeStagedTextbook,
  removeMediaFile,
  removeStagedUpload,
  streamMediaFile,
  validateDocumentBytes,
  writeTextbookFile,
} from '../lib/mediaFiles.js';

export const MAX_DOCUMENT_BYTES = 200 * 1024 * 1024;
type DocumentKind = 'textbook' | 'reading';
type DocumentFormat = 'pdf' | 'epub';

interface DocumentMetaRow {
  id: string;
  title: string;
  format: DocumentFormat;
  kind: DocumentKind;
  size: number;
  classId: string;
  className: string;
  filePath: string;
}

interface DownloadTokenPayload {
  purpose: 'textbook-download';
  docId: string;
  sub: string;
  role: 'teacher' | 'student';
}

function membershipSql(role: 'teacher' | 'student'): string {
  if (role === 'teacher') {
    return `WHERE (
      EXISTS (SELECT 1 FROM class_teachers m WHERE m.class_id = t.class_id AND m.teacher_id = @userId)
      OR EXISTS (
        SELECT 1 FROM content_items ci
        LEFT JOIN assignments a ON a.content_id = ci.id
        LEFT JOIN class_teachers ct ON ct.class_id = a.class_id
        WHERE ci.deleted_at IS NULL
          AND ci.kind = 'reading'
          AND json_extract(ci.body_json, '$.document.textbookId') = t.id
          AND (ci.teacher_id = @userId OR ct.teacher_id = @userId)
      )
    )`;
  }
  return `WHERE (
    EXISTS (SELECT 1 FROM enrollments m WHERE m.class_id = t.class_id AND m.student_id = @userId)
    OR EXISTS (
      SELECT 1 FROM assignments a
      JOIN enrollments e ON e.class_id = a.class_id
      JOIN content_items ci ON ci.id = a.content_id
      WHERE e.student_id = @userId
        AND a.visible = 1
        AND (a.release_at IS NULL OR julianday(a.release_at) <= julianday())
        AND ci.kind = 'reading'
        AND json_extract(ci.body_json, '$.document.textbookId') = t.id
    )
  )`;
}

function baseSelect(role: 'teacher' | 'student'): string {
  return `SELECT t.id, t.title, t.format, t.kind, t.byte_size AS size,
                 t.class_id AS classId, c.name AS className, t.file_path AS filePath
          FROM textbooks t
          JOIN classes c ON c.id = t.class_id
          ${membershipSql(role)}`;
}

function publicBook(row: DocumentMetaRow) {
  return {
    id: row.id,
    title: row.title,
    format: row.format,
    kind: row.kind,
    size: row.size,
    classId: row.classId,
    className: row.className,
  };
}

function mimeForFormat(format: DocumentFormat): string {
  return format === 'pdf' ? 'application/pdf' : 'application/epub+zip';
}

function attachmentHeader(title: string, format: DocumentFormat): string {
  const safe = title.replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'document';
  const ascii = safe.normalize('NFKD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '').trim() || 'document';
  return `attachment; filename="${ascii}.${format}"; filename*=UTF-8''${encodeURIComponent(safe + '.' + format)}`;
}

function parseKind(rawKind: unknown): DocumentKind | null {
  if (rawKind === undefined || rawKind === '') return 'textbook';
  if (rawKind === 'textbook' || rawKind === 'reading') return rawKind;
  return null;
}

function parseFormat(rawFormat: unknown): DocumentFormat | null {
  if (rawFormat === 'pdf' || rawFormat === 'epub') return rawFormat;
  return null;
}

export function canTeacherUseTextbook(teacherId: string, textbookId: string): boolean {
  const row = prepare(baseSelect('teacher') + ' AND t.id = @docId').get({ userId: teacherId, docId: textbookId });
  return !!row;
}

export const publicTextbookDownloadRouter = Router();

publicTextbookDownloadRouter.get('/:id/download', (req, res) => {
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  if (!token) {
    res.status(401).json({ error: 'Download token missing' });
    return;
  }
  let payload: DownloadTokenPayload;
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as Partial<DownloadTokenPayload>;
    if (
      decoded.purpose !== 'textbook-download'
      || decoded.docId !== req.params.id
      || (decoded.role !== 'teacher' && decoded.role !== 'student')
      || typeof decoded.sub !== 'string'
    ) {
      res.status(401).json({ error: 'Invalid download token' });
      return;
    }
    payload = decoded as DownloadTokenPayload;
  } catch {
    res.status(401).json({ error: 'Download link expired' });
    return;
  }

  const book = prepare(baseSelect(payload.role) + ' AND t.id = @docId')
    .get({ userId: payload.sub, docId: payload.docId }) as DocumentMetaRow | undefined;
  if (!book) {
    res.status(404).json({ error: 'Textbook unavailable' });
    return;
  }
  streamMediaFile(req, res, {
    filePath: book.filePath,
    byteSize: book.size,
    contentType: mimeForFormat(book.format),
    cacheControl: 'private, no-store, no-transform',
    disposition: attachmentHeader(book.title, book.format),
  });
});

// Mounted after the role middleware. Scope metadata, reads, and download tokens
// to current membership (or an active reading assignment referencing the doc).
export function textbooks(role: 'teacher' | 'student') {
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store, no-transform');
    next();
  });

  router.get('/', (req, res) => {
    const userId = role === 'teacher' ? req.teacherId! : req.studentId!;
    const rows = prepare(baseSelect(role) + ' ORDER BY t.rowid DESC').all({ userId }) as DocumentMetaRow[];
    res.json({ books: rows.map(publicBook) });
  });

  router.get('/:id/file', (req, res) => {
    const userId = role === 'teacher' ? req.teacherId! : req.studentId!;
    const book = prepare(baseSelect(role) + ' AND t.id = @docId')
      .get({ userId, docId: req.params.id }) as DocumentMetaRow | undefined;
    if (!book) {
      res.status(404).json({ error: 'Textbook unavailable' });
      return;
    }
    streamMediaFile(req, res, {
      filePath: book.filePath,
      byteSize: book.size,
      contentType: mimeForFormat(book.format),
      cacheControl: 'private, no-store, no-transform',
      disposition: 'attachment',
    });
  });

  router.post('/:id/download', (req, res) => {
    const userId = role === 'teacher' ? req.teacherId! : req.studentId!;
    const book = prepare(baseSelect(role) + ' AND t.id = @docId')
      .get({ userId, docId: req.params.id }) as DocumentMetaRow | undefined;
    if (!book) {
      res.status(404).json({ error: 'Textbook unavailable' });
      return;
    }
    const payload: DownloadTokenPayload = { purpose: 'textbook-download', docId: book.id, sub: userId, role };
    const token = jwt.sign(payload, config.jwtSecret, { expiresIn: '60s' });
    res.json({ url: `/api/textbooks/${book.id}/download?token=${encodeURIComponent(token)}` });
  });

  if (role === 'teacher') {
    router.use('/class/:classId', (req, res, next) => {
      if (!getTeacherClassRole(req.params.classId, req.teacherId!)) {
        res.status(404).json({ error: 'Class not found' });
        return;
      }
      next();
    });

    router.post('/class/:classId/uploads', (req, res) => {
      const size = Number(req.body?.size);
      if (!Number.isInteger(size) || size < 1 || size > MAX_DOCUMENT_BYTES) {
        res.status(400).json({ error: `Choose a file up to ${MAX_DOCUMENT_BYTES / (1024 * 1024)} MB.` });
        return;
      }
      const uploadId = createStagedUpload();
      res.status(201).json({ uploadId });
    });

    router.put(
      '/class/:classId/uploads/:uploadId',
      raw({ type: 'application/octet-stream', limit: '20mb', inflate: false }),
      (req, res) => {
        const offset = Number(req.query.offset);
        if (!Number.isInteger(offset) || offset < 0 || !Buffer.isBuffer(req.body) || req.body.length === 0) {
          res.status(400).json({ error: 'Invalid upload chunk.' });
          return;
        }
        try {
          const nextOffset = appendStagedChunk(req.params.uploadId, offset, req.body, MAX_DOCUMENT_BYTES);
          res.json({ offset: nextOffset });
        } catch (err) {
          const status = (err as { status?: number }).status ?? 400;
          const message = err instanceof Error ? err.message : 'Could not store upload chunk.';
          const current = (err as { offset?: number }).offset;
          res.status(status).json({ error: message, ...(current !== undefined ? { offset: current } : {}) });
        }
      },
    );

    router.post('/class/:classId/uploads/:uploadId/complete', (req, res) => {
      const format = parseFormat(req.body?.format);
      const kind = parseKind(req.body?.kind);
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const size = Number(req.body?.size);
      if (!format || !kind || !title || title.length > 200 || !Number.isInteger(size) || size < 1 || size > MAX_DOCUMENT_BYTES) {
        removeStagedUpload(req.params.uploadId);
        res.status(400).json({ error: 'Choose a PDF or EPUB with a title of up to 200 characters.' });
        return;
      }
      const id = randomUUID();
      try {
        const stored = finalizeStagedTextbook(req.params.uploadId, id, format, size);
        try {
          prepare(
            'INSERT INTO textbooks (id, class_id, title, format, kind, file_path, byte_size) VALUES (?, ?, ?, ?, ?, ?, ?)'
          ).run(id, req.params.classId, title, format, kind, stored.filePath, stored.byteSize);
        } catch (dbErr) {
          removeMediaFile(stored.filePath);
          throw dbErr;
        }
        res.status(201).json({ id, kind });
      } catch (err) {
        const status = (err as { status?: number }).status ?? 400;
        res.status(status).json({ error: err instanceof Error ? err.message : 'Could not complete upload.' });
      }
    });

    router.post('/class/:classId', raw({ type: 'application/octet-stream', limit: '95mb', inflate: false }), (req, res) => {
      const format = parseFormat(req.query.format);
      const kind = parseKind(req.query.kind);
      const title = typeof req.query.title === 'string' ? req.query.title.trim() : '';
      const bytes = req.body;
      if (!format || !kind || !title || title.length > 200 || !Buffer.isBuffer(bytes) || !validateDocumentBytes(bytes, format)) {
        res.status(400).json({ error: 'Choose a PDF or EPUB with a title of up to 200 characters.' });
        return;
      }
      if (!getTeacherClassRole(req.params.classId, req.teacherId!)) {
        res.sendStatus(404);
        return;
      }
      const id = randomUUID();
      const stored = writeTextbookFile(id, format, bytes);
      try {
        prepare(
          'INSERT INTO textbooks (id, class_id, title, format, kind, file_path, byte_size) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).run(id, req.params.classId, title, format, kind, stored.filePath, stored.byteSize);
      } catch (err) {
        removeMediaFile(stored.filePath);
        throw err;
      }
      res.status(201).json({ id, kind });
    });

    router.patch('/class/:classId/:id', (req, res) => {
      const existing = prepare(
        `SELECT t.id, t.title, t.format, t.kind, t.byte_size AS size,
                t.class_id AS classId, c.name AS className, t.file_path AS filePath
         FROM textbooks t JOIN classes c ON c.id = t.class_id
         WHERE t.class_id = ? AND t.id = ?`
      ).get(req.params.classId, req.params.id) as DocumentMetaRow | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }
      const nextTitle = req.body?.title !== undefined ? String(req.body.title).trim() : existing.title;
      const nextKind = req.body?.kind !== undefined ? parseKind(req.body.kind) : existing.kind;
      if (!nextTitle || nextTitle.length > 200 || !nextKind) {
        res.status(400).json({ error: 'Provide a valid title (up to 200 characters) and kind (textbook or reading).' });
        return;
      }
      prepare('UPDATE textbooks SET title = ?, kind = ? WHERE class_id = ? AND id = ?')
        .run(nextTitle, nextKind, req.params.classId, req.params.id);
      res.json({ book: publicBook({ ...existing, title: nextTitle, kind: nextKind }) });
    });

    router.delete('/class/:classId/:id', (req, res) => {
      const row = prepare('SELECT file_path FROM textbooks WHERE class_id = ? AND id = ?')
        .get(req.params.classId, req.params.id) as { file_path: string } | undefined;
      if (!row) {
        res.sendStatus(404);
        return;
      }
      prepare('DELETE FROM textbooks WHERE class_id = ? AND id = ?').run(req.params.classId, req.params.id);
      removeMediaFile(row.file_path);
      res.sendStatus(204);
    });
  }
  return router;
}
