// Run from the repository root after building server/ with Node 22.
// Only synthetic records live here. Never attach this demo to a configured database.
import { createServer } from '../node_modules/vite/dist/node/index.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
const dir = mkdtempSync(join(tmpdir(), 'bonjour-preview-'));
Object.assign(process.env, {
  DATA_DIR: dir,
  DB_PATH: join(dir, 'preview.sqlite3'),
  JWT_SECRET: randomUUID(),
  VITE_CLASS_PREVIEW: '1',
});
const { db } = await import('./dist/db/connection.js');
const { runMigrations } = await import('./dist/db/migrate.js');
runMigrations(db);
const { app } = await import('./dist/app.js');
const { signToken } = await import('./dist/auth/jwt.js');
const { createTeacher } = await import('./dist/db/queries/teachers.js');
const { createStudent } = await import('./dist/db/queries/students.js');
const { createClass, updateClass, enrollStudent } = await import('./dist/db/queries/classes.js');
const { createAnnouncement } = await import('./dist/db/queries/announcements.js');
const { createContent } = await import('./dist/db/queries/content.js');
const { createAssignment, updateAssignment } = await import('./dist/db/queries/assignments.js');
const { recordAttempt } = await import('./dist/db/queries/attempts.js');
const teacher = createTeacher('Camille Martin', 'camille@example.invalid', '', '');
const students = ['Léa Petit', 'Alex Lee', 'Emma Moreau', 'Noah Ali'].map((name, i) =>
  createStudent(name, i + '@example.invalid', '', ''),
);
for (const [i, name] of ['Français A1', 'Atelier de conversation', 'Culture française'].entries()) {
  const c = createClass(teacher.id, name);
  updateClass(c.id, {
    workspace: { color: ['#ce5849', '#42765b', '#5083ab'][i], cover: [2, 0, 1][i], materials: [] },
  });
  for (const student of students) enrollStudent(student.id, c.id);
  createAnnouncement(
    c.id,
    ['Bring your notebook', 'Café conversation', 'Paris on Friday'][i],
    [
      'We’ll review greetings and introductions on Monday.',
      'Prepare a short dialogue with a partner.',
      'Our next class explores the streets of Montmartre.',
    ][i],
    true,
  );
  const cards = [
    ['Les salutations', 'Hello', 'Bonjour'],
    ['Au café', 'A coffee, please', 'Un café, s’il vous plaît'],
    ['Une journée à Paris', 'The river', 'La rivière'],
    ['Les couleurs', 'Blue', 'Bleu'],
  ];
  for (const [title, word, answer] of [cards[i], cards[3]]) {
    const content = createContent(teacher.id, title, 'Choose the right translation.', {
      kind: 'quiz',
      items: [{ type: 'multiple-choice', prompt: word, answer, options: [answer, 'Le vélo', 'Demain'] }],
      xpReward: 10,
    });
    const task = createAssignment(c.id, content.id, {
      dueAt: new Date(Date.now() + (i + 1) * 86400000).toISOString(),
    });
    updateAssignment(task.id, { module: title === 'Les couleurs' ? 'Revision' : 'Unité 1' });
    students.forEach((s, j) => {
      if (j === 1 || j === 2 || (!j && title === 'Les couleurs'))
        recordAttempt(s.id, task.id, [], j === 2 ? 75 : 100, 10);
    });
  }
}
const vite = await createServer({
  server: { host: '0.0.0.0', port: Number(process.env.PREVIEW_PORT || 9081), strictPort: true },
  plugins: [
    {
      name: 'isolated-class-preview',
      configureServer(server) {
        server.middlewares.use('/sample', (req, res, next) => {
          if (req.url === '/teacher' || req.url === '/student') {
            const role = req.url.slice(1);
            const { name, email, id } = role === 'teacher' ? teacher : students[0];
            res.setHeader('Cache-Control', 'no-store');
            return res.end(
              JSON.stringify({
                profile: { name, email, id },
                role,
                token: signToken({ sub: id, role, tokenVersion: 0 }),
              }),
            );
          }
          if (!req.url.startsWith('/api/teacher/') && !req.url.startsWith('/api/student/') && !req.url.startsWith('/api/auth/')) {
            res.statusCode = 404;
            return res.end();
          }
          app(req, res, next);
        });
      },
    },
  ],
});
await vite.listen();
vite.printUrls();
