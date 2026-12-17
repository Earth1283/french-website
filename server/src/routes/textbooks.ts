import { randomUUID } from 'node:crypto';
import { Router, raw } from 'express';
import { prepare } from '../db/connection.js';
import { getTeacherClassRole } from '../db/queries/classes.js';

// Mounted after the role middleware. Scope both metadata and byte reads to
// current membership, including when a previously opened URL is revisited.
export function textbooks(role: 'teacher' | 'student') {
  const router = Router();
  const membership = role === 'teacher'
    ? 'JOIN class_teachers m ON m.class_id = t.class_id WHERE m.teacher_id = ?'
    : 'JOIN enrollments m ON m.class_id = t.class_id WHERE m.student_id = ?';
  const query = `SELECT t.id, t.title, t.format, length(t.data) AS size,
    t.class_id AS classId, c.name AS className FROM textbooks t
    JOIN classes c ON c.id = t.class_id ${membership}`;

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store, no-transform');
    next();
  });

  router.get('/', (req, res) => {
    const books = prepare(query + ' ORDER BY t.rowid DESC').all(req.teacherId ?? req.studentId);
    res.json({ books });
  });

  router.get('/:id/file', (req, res) => {
    const book = prepare(query + ' AND t.id = ?').get(req.teacherId ?? req.studentId, req.params.id) as { size: number; format: string } | undefined;
    if (!book) return res.status(404).json({ error: 'Textbook unavailable' });
    const ranges = req.range(book.size);
    res.set('Accept-Ranges', 'bytes');
    let start = 0, end = book.size - 1;
    if (ranges !== undefined) {
      if (typeof ranges === 'number' || ranges.type !== 'bytes' || ranges.length !== 1) {
        return res.status(416).set('Content-Range', 'bytes */' + book.size).end();
      }
      ({ start, end } = ranges[0]);
      res.status(206).set('Content-Range', `bytes ${start}-${end}/${book.size}`);
    }
    const length = end - start + 1;
    res.set({
      'Content-Type': book.format === 'pdf' ? 'application/pdf' : 'application/epub+zip',
      'Content-Length': String(length),
      'Content-Disposition': 'attachment',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    const row = prepare('SELECT substr(data, ?, ?) AS bytes FROM textbooks WHERE id = ?')
      .get(start + 1, length, req.params.id) as { bytes: Buffer };
    res.end(row.bytes);
  });

  if (role === 'teacher') {
    router.use('/class/:classId', (req, res, next) => {
      if (!getTeacherClassRole(req.params.classId, req.teacherId!)) {
        return res.status(404).json({ error: 'Class not found' });
      }
      next();
    });
    router.post('/class/:classId', raw({ type: 'application/octet-stream', limit: '100mb', inflate: false }), (req, res) => {
      const { format } = req.query;
      const title = typeof req.query.title === 'string' ? req.query.title.trim() : '';
      const bytes = req.body;
      if (!title || title.length > 200 || !Buffer.isBuffer(bytes) ||
          !(format === 'pdf' && bytes.subarray(0, 1024).includes('%PDF-') ||
            format === 'epub' && bytes.subarray(0, 4).equals(Buffer.from('PK\x03\x04')) &&
            bytes.includes('META-INF/container.xml') && bytes.includes('application/epub+zip'))) {
        return res.status(400).json({ error: 'Choose a PDF or EPUB with a title of up to 200 characters.' });
      }
      if (!getTeacherClassRole(req.params.classId, req.teacherId!)) return res.sendStatus(404);
      const id = randomUUID();
      prepare('INSERT INTO textbooks (id, class_id, title, format, data) VALUES (?, ?, ?, ?, ?)')
        .run(id, req.params.classId, title, format, bytes);
      res.status(201).json({ id });
    });
    router.delete('/class/:classId/:id', (req, res) => {
      const result = prepare('DELETE FROM textbooks WHERE class_id = ? AND id = ?').run(req.params.classId, req.params.id);
      res.sendStatus(result.changes ? 204 : 404);
    });
  }
  return router;
}
