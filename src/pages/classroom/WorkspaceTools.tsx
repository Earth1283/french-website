import { useState, useEffect, useContext } from 'react';

import { classroomApi as api } from '../../services/classroom';
import { useClassroomStore } from '../../stores/classroomStore';
import { UNITS } from '../../data/units';
import type { ClassInfo, ClassroomContent } from '../../types/classroom';
import { appearance, CourseContext } from '../Workspace';
export function Invite({ cls }: { cls: ClassInfo }) {
  const url = useClassroomStore((s) => s.backendUrl);
  const link =
    location.origin +
    location.pathname +
    '#/classes/connect?' +
    new URLSearchParams({ server: url || '', code: cls.join_code });
  const invitation =
    import.meta.env.DEV && url === location.origin + '/sample'
      ? location.origin + '/?demo=student#/workspace/course/' + cls.id
      : link;
  const [qr, set] = useState(''),
    [msg, say] = useState('Copy invitation');
  useEffect(() => {
    import('qrcode').then((q) => q.default.toDataURL(invitation, { width: 220 })).then(set);
  }, [invitation]);
  return (
    <details className="blockList p-4">
      <summary>Invite students</summary>
      {qr && <img src={qr} alt="Class invitation QR code" />}
      <input
        aria-label="Invitation link"
        className="w-full"
        value={invitation}
        readOnly
        onFocus={(e) => e.target.select()}
      />
      <button
        className="outlineBtn mt-3"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(invitation);
            say('Copied');
          } catch {
            say('Select the link to copy');
          }
        }}
      >
        {msg}
      </button>
    </details>
  );
}
export function ClassSettings({ cls }: { cls: ClassInfo }) {
  const [data, set] = useState(() => appearance(cls)),
    [msg, say] = useState('');
  const { reload } = useContext(CourseContext);
  return (
    <div className="blockList p-5 mt-4 space-y-4">
      <h2>Class design</h2>
      <label>
        Accent{' '}
        <input type="color" value={data.color} onChange={(e) => set({ ...data, color: e.target.value })} />
      </label>
      <div className="tabs">
        {['Conversation', 'Listening', 'Books', 'Writing'].map((n, i) => (
          <button
            key={i}
            aria-label={n}
            aria-pressed={data.cover === i}
            onClick={() => set({ ...data, cover: i })}
          >
            <i className={'art art' + i} />
          </button>
        ))}
      </div>
      <h3>Materials</h3>
      {data.materials.map((m, i) => (
        <div key={i} className="line">
          {m.title}
          <button onClick={() => set({ ...data, materials: data.materials.filter((_, j) => i !== j) })}>
            Remove
          </button>
        </div>
      ))}
      <form
        className="line"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          set({
            ...data,
            materials: [
              ...data.materials,
              { title: String(f.get('title')), url: String(f.get('url')), pinned: f.has('pin') },
            ],
          });
          e.currentTarget.reset();
        }}
      >
        <input required name="title" placeholder="Resource title" aria-label="Resource title" />
        <input
          required
          name="url"
          type="url"
          pattern="https://.*"
          placeholder="https://"
          aria-label="Material URL"
        />
        <label>
          <input type="checkbox" name="pin" /> Pin
        </label>
        <button className="outlineBtn">Add</button>
      </form>
      <button
        className="solidBtn"
        onClick={async () => {
          try {
            await api.patch('/api/teacher/classes/' + cls.id, { workspace: data });
            reload();
            say('Saved');
          } catch {
            say('Could not save class settings.');
          }
        }}
      >
        Save changes
      </button>{' '}
      {msg}
    </div>
  );
}
export function Curriculum({ courses }: { courses: ClassInfo[] }) {
  const [id, pick] = useState(UNITS[0].lessons[0].id),
    [msg, say] = useState(''),
    [busy, wait] = useState(false);
  const lesson = UNITS.flatMap((u) => u.lessons).find((l) => l.id === id)!;
  const { reload } = useContext(CourseContext);
  return (
    <div className="sheet">
      <h1>Assign a lesson</h1>
      <div className="blockList p-5 mt-6 space-y-4">
        <select
          aria-label="Lesson"
          value={id}
          onChange={(e) => {
            pick(e.target.value);
            say('');
          }}
        >
          {UNITS.map((u) => (
            <optgroup label={u.tagline} key={u.id}>
              {u.lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <p>{lesson.subtitle}</p>
        <details>
          <summary>Preview lesson</summary>
          {lesson.vocab.map((v) => (
            <p key={v.id}>
              {v.french} · {v.english}
            </p>
          ))}
          {lesson.exercises.map((x, i) => (
            <div className="row" key={i}>
              {x.prompt} {x.options?.join(' / ')}
            </div>
          ))}
        </details>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget),
              classIds = f.getAll('class');
            if (!classIds.length) return say('Select a class first.');
            wait(true);
            try {
              const { content } = await api.post<{ content: ClassroomContent }>('/api/teacher/content', {
                title: lesson.title,
                subtitle: lesson.subtitle,
                body: {
                  kind: 'lesson',
                  exercises: lesson.exercises,
                  vocab: lesson.vocab,
                  xpReward: lesson.xpReward,
                },
              });
              await api.post('/api/teacher/assignments/bulk', {
                classIds,
                contentId: content.id,
                dueAt: f.get('due') ? new Date(String(f.get('due'))).toISOString() : null,
              });
              reload();
              say('Assigned to ' + classIds.length + ' class(es).');
            } catch (e) {
              say(e instanceof Error ? e.message : 'Could not assign lesson.');
            } finally {
              wait(false);
            }
          }}
        >
          {courses.map((c) => (
            <label className="block" key={c.id}>
              <input type="checkbox" name="class" value={c.id} /> {c.name}
            </label>
          ))}
          <label className="block">
            Deadline <input type="datetime-local" name="due" />
          </label>
          <button className="solidBtn" disabled={busy}>
            Assign lesson
          </button>
          <p role="status">{msg}</p>
        </form>
      </div>
    </div>
  );
}
type Note = { student_id: string; name: string; author: string; message: string };
export function Notes({ id, teacher = false }: { id: string; teacher?: boolean }) {
  const [notes, set] = useState<Note[]>([]),
    [msg, say] = useState('');
  const url = '/api/' + (teacher ? 'teacher' : 'student') + '/assignments/' + id + '/notes';
  useEffect(() => {
    api
      .get<{ notes: Note[] }>(url)
      .then((r) => set(r.notes))
      .catch(() => say('Messages unavailable.'));
  }, [url]);
  const students = teacher ? [...new Set(notes.map((n) => n.student_id))] : [''];
  return (
    <details className="blockList p-4 text-left text-sm">
      <summary>
        {teacher ? 'Student questions' : 'Ask your teacher'} · {notes.length}
      </summary>
      {students.map((studentId) => (
        <div className="mt-3" key={studentId}>
          {notes
            .filter((n) => !teacher || n.student_id === studentId)
            .map((n, i) => (
              <p key={i}>
                <b>{n.author === 'Teacher' ? 'Teacher' : n.name || 'You'}</b> {n.message}
              </p>
            ))}
          <form
            className="flex gap-2 mt-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              try {
                const res = await api.post<{ notes: Note[] }>(url, {
                  studentId,
                  message: new FormData(form).get('message'),
                });
                set(res.notes);
                form.reset();
                say('');
              } catch {
                say('Could not send message.');
              }
            }}
          >
            <input
              required
              maxLength={2000}
              className="ios-input min-w-0"
              aria-label="Private message"
              placeholder="Private message"
              name="message"
            />
            <button className="outlineBtn">Send</button>
          </form>
        </div>
      ))}
      {msg}
    </details>
  );
}
