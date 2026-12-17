import { Textbooks } from '../components/reader/Textbooks';
import { createContext, useContext, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, ChevronRight, ChevronLeft } from 'lucide-react';
import { classroomApi as api, ClassroomApiError } from '../services/classroom';
import { useClassroomStore } from '../stores/classroomStore';
import type { AnnouncementInfo, AssignmentInfo, ClassInfo, GradebookResponse } from '../types/classroom';
import { Drills } from './Dashboard';
import { buildGradebookCsv } from '../utils/gradebookCsv';
import { ClassSettings, Curriculum, Invite } from './classroom/WorkspaceTools';

type Course = ClassInfo & { work: AssignmentInfo[]; news: AnnouncementInfo[] };
type Resource = { title: string; url: string; pinned: boolean };
export function appearance(c: ClassInfo): { color: string; cover: number; materials: Resource[] } {
  return { color: '#537fa6', cover: 0, materials: [], ...JSON.parse(c.workspace || '{}') };
}
export function useCourseLoader() {
  const { role, token, profile, backendUrl } = useClassroomStore(),
    { pathname } = useLocation();
  const [courses, set] = useState<Course[]>([]),
    [error, fail] = useState(''),
    [loading, busy] = useState(true),
    [revision, update] = useState(0);
  const reload = () => update((v) => v + 1);
  useEffect(() => {
    window.addEventListener('online', reload);
    return () => window.removeEventListener('online', reload);
  }, []);
  useEffect(() => {
    let ignore = false;
    const key = 'classes:' + backendUrl + ':' + role + ':' + profile?.id;
    fail('');
    busy(true);
    if (!role || !token) {
      set([]);
      busy(false);
      return;
    }
    async function load() {
      const base = '/api/' + role + '/classes';
      const { classes } = await api.get<{ classes: ClassInfo[] }>(base);
      const result = await Promise.all(
        classes
          .filter((c) => !c.archived_at)
          .map(async (c) => {
            const url = base + '/' + c.id;
            const [a, n] = await Promise.all([
              api.get<{ assignments: AssignmentInfo[] }>(url + '/assignments'),
              api.get<{ announcements: AnnouncementInfo[] }>(url + '/announcements'),
            ]);
            return { ...c, work: a.assignments, news: n.announcements };
          }),
      );
      if (ignore) return;
      set(result);
      if (role === 'student')
        try {
          sessionStorage.setItem(key, JSON.stringify(result));
        } catch {}
    }
    load()
      .catch((e) => {
        if (ignore) return;
        const cached =
          e instanceof ClassroomApiError && e.status === 0 && role === 'student'
            ? sessionStorage.getItem(key)
            : null;
        set(cached ? JSON.parse(cached) : []);
        fail(
          cached
            ? 'Offline. Showing saved class information. Reconnect to submit.'
            : 'Classroom unavailable. Check your connection or sign in again.',
        );
      })
      .finally(() => {
        if (!ignore) busy(false);
      });
    return () => {
      ignore = true;
    };
  }, [
    role,
    token,
    backendUrl,
    profile?.id,
    pathname === '/' || pathname.startsWith('/workspace/') ? pathname : '',
    revision,
  ]);
  return { courses, loading, error, reload };
}
export const CourseContext = createContext<ReturnType<typeof useCourseLoader>>({
  courses: [],
  loading: true,
  error: '',
  reload: () => {},
});
const target = (a: AssignmentInfo, teacher: boolean) =>
  teacher ? '/classes/' + a.class_id + '/assignments/' + a.id + '/results' : '/classes/assignment/' + a.id;
function date(s?: string | null) {
  return s
    ? new Date(s).toLocaleDateString('en-GB', { month: 'short', day: 'numeric', year: 'numeric' })
    : 'No deadline';
}
function status(a: AssignmentInfo, teacher: boolean) {
  if (teacher)
    return !a.visible
      ? 'Hidden'
      : a.release_at && Date.parse(a.release_at) > Date.now()
        ? 'Scheduled'
        : a.unresolvedFlagCount
          ? a.unresolvedFlagCount + ' flagged'
          : 'Published';
  return a.completed
    ? a.score == null
      ? 'Submitted'
      : 'Reviewed · ' + Math.round(a.score) + '%'
    : a.due_at && Date.parse(a.due_at) < Date.now()
      ? 'Overdue'
      : 'To do';
}
export function Notices({ courses }: { courses: Course[] }) {
  const teacher = useClassroomStore((s) => s.role === 'teacher');
  const tasks = courses
    .flatMap((c) => c.work)
    .filter((a) => a.due_at || a.completed || a.unresolvedFlagCount);
  return (
    <div className="mt-4">
      {!tasks.length && !courses.some((c) => c.news.length) && <p>You’re all caught up.</p>}
      {courses.map((c) =>
        c.news.map((n) => (
          <div key={n.id} className="row">
            <div>
              <b>{n.title}</b>
              <p>
                {c.name} · {n.body}
              </p>
            </div>
          </div>
        )),
      )}
      {tasks.map((a) => (
        <Link className="row" to={target(a, teacher)} key={a.id}>
          <div>
            {a.title}
            <p>
              {status(a, teacher)} · {date(a.due_at)}
            </p>
          </div>
        </Link>
      ))}
    </div>
  );
}
function Gradebook({ c }: { c: Course }) {
  const [book, set] = useState<GradebookResponse>(),
    [error, fail] = useState('');
  useEffect(() => {
    api
      .get<GradebookResponse>('/api/teacher/classes/' + c.id + '/gradebook')
      .then(set)
      .catch((e) => fail(e.message));
  }, [c.id]);
  if (!book) return <p>{error || 'Loading grades…'}</p>;
  const average = (scores: (number | null)[]) => {
    const values = scores.filter((x): x is number => x != null);
    return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) + '%' : '—';
  };
  return (
    <>
      <div className="line sectionTitle">
        <h2>{c.name}</h2>
        <a
          download="gradebook.csv"
          href={'data:text/csv;charset=utf-8,' + encodeURIComponent(buildGradebookCsv(book))}
        >
          Export CSV
        </a>
      </div>
      <div className="blockList" style={{ overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Student</th>
              {book.assignments.map((a) => (
                <th key={a.id}>
                  <Link className="textLink" to={'/classes/' + c.id + '/assignments/' + a.id + '/results'}>
                    {a.title}
                  </Link>
                </th>
              ))}
              <th>Average</th>
            </tr>
          </thead>
          <tbody>
            {book.roster.map((s) => (
              <tr key={s.id}>
                <th>
                  <Link to={'/classes/' + c.id + '/students/' + s.id}>{s.name}</Link>
                </th>
                {book.assignments.map((a) => {
                  const cell = book.cells.find((x) => x.assignmentId === a.id && x.studentId === s.id);
                  return (
                    <td
                      key={a.id}
                      style={{ color: cell?.completed ? 'var(--success)' : 'var(--text-muted)' }}
                    >
                      {!cell?.completed
                        ? 'Pending'
                        : cell.score == null
                          ? 'Submitted'
                          : Math.round(cell.score) + '%'}
                    </td>
                  );
                })}
                <td>{average(book.cells.filter((x) => x.studentId === s.id).map((x) => x.score))}</td>
              </tr>
            ))}
            <tr>
              <th>Class average</th>
              {book.assignments.map((a) => (
                <td key={a.id}>
                  {average(book.cells.filter((x) => x.assignmentId === a.id).map((x) => x.score))}
                </td>
              ))}
              <td>{average(book.cells.map((x) => x.score))}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
function Calendar({ items, teacher }: { items: AssignmentInfo[]; teacher: boolean }) {
  const [view, choose] = useState('Month'),
    [cursor, move] = useState(new Date());
  const week = view === 'Week',
    start = new Date(cursor.getFullYear(), cursor.getMonth(), week ? cursor.getDate() : 1);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  function advance(n: number) {
    const d = new Date(cursor);
    if (week) d.setDate(d.getDate() + 7 * n);
    else d.setMonth(d.getMonth() + n, 1);
    move(d);
  }
  return (
    <>
      <div className="line sectionTitle">
        <select value={view} aria-label="Calendar view" onChange={(e) => choose(e.target.value)}>
          {['Month', 'Week', 'Agenda'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        {view !== 'Agenda' && (
          <div className="line">
            <button aria-label="Previous" onClick={() => advance(-1)}>
              <ChevronLeft />
            </button>
            {cursor.toLocaleString('en', { month: 'long', year: 'numeric' })}
            <button aria-label="Next" onClick={() => advance(1)}>
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
      {view !== 'Agenda' && (
        <div className="overflow-x-auto">
          <div className="calendar">
            {Array.from({ length: week ? 7 : 42 }, (_, i) => {
              const d = new Date(start);
              d.setDate(d.getDate() + i);
              return (
                <div
                  key={i}
                  style={{
                    background: d.toDateString() === new Date().toDateString() ? 'var(--blue)' : undefined,
                  }}
                >
                  <b>{d.toLocaleDateString('en', { weekday: 'short', day: 'numeric' })}</b>
                  {items
                    .filter((a) => a.due_at && new Date(a.due_at).toDateString() === d.toDateString())
                    .map((a) => (
                      <Link key={a.id} to={target(a, teacher)}>
                        {a.title}
                      </Link>
                    ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
function EditWork({ a }: { a: AssignmentInfo }) {
  const { reload } = useContext(CourseContext);
  const [msg, set] = useState('');
  function local(s?: string | null) {
    if (!s) return '';
    const d = new Date(s);
    return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  return (
    <details className="px-5 pb-3">
      <summary>Schedule and organize</summary>
      <form
        className="line mt-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const stamp = (k: string) => (f.get(k) ? new Date(String(f.get(k))).toISOString() : null);
          try {
            await api.patch('/api/teacher/assignments/' + a.id, {
              module: f.get('module'),
              dueAt: stamp('due'),
              releaseAt: stamp('release'),
              visible: f.has('visible'),
            });
            reload();
            set('Saved');
          } catch {
            set('Could not save changes.');
          }
        }}
      >
        <label>
          Module
          <input name="module" defaultValue={a.module} maxLength={120} />
        </label>
        <label>
          Release
          <input type="datetime-local" name="release" defaultValue={local(a.release_at)} />
        </label>
        <label>
          Due
          <input type="datetime-local" name="due" defaultValue={local(a.due_at)} />
        </label>
        <label>
          <input name="visible" type="checkbox" defaultChecked={!!a.visible} /> Visible
        </label>
        <button className="outlineBtn">Save</button>
        {msg}
      </form>
    </details>
  );
}
function People({ id, teacher }: { id: string; teacher: boolean }) {
  const [people, set] = useState<{ name: string; role: string }[]>([]);
  useEffect(() => {
    api
      .get<{ people?: typeof people; teachers?: typeof people }>(
        '/api/' + (teacher ? 'teacher' : 'student') + '/classes/' + id + (teacher ? '/teachers' : '/people'),
      )
      .then((r) => set(r.people || r.teachers || []))
      .catch(() => set([]));
  }, [id, teacher]);
  return (
    <div className="blockList">
      {people.map((p, i) => (
        <div key={i} className="row">
          {p.name} · {p.role === 'owner' ? 'Teacher' : 'Co-teacher'}
        </div>
      ))}
      <p className="row">Only teachers can see the student roster.</p>
    </div>
  );
}
export function Workspace() {
  const { pathname } = useLocation(),
    { courses, loading, error } = useContext(CourseContext);
  const { role, profile, token } = useClassroomStore();
  const [, , page, id] = pathname.split('/');
  const [filter, select] = useState(''),
    [tab, choose] = useState('Overview'),
    [modules, group] = useState(false);
  const course = courses.find((c) => c.id === (id || filter)),
    teacher = role === 'teacher',
    preview = teacher && page === 'preview',
    manage = teacher && !preview;
  const listed = course ? [course] : courses;
  const work = listed
    .flatMap((c) => c.work)
    .filter((a) => !preview || (a.visible && (!a.release_at || Date.parse(a.release_at) <= Date.now())))
    .sort(
      (a, b) =>
        Number(!!a.completed) - Number(!!b.completed) ||
        (a.due_at ? Date.parse(a.due_at) : Infinity) - (b.due_at ? Date.parse(b.due_at) : Infinity),
    );
  if (page === 'practice')
    return (
      <div className="sheet">
        <h1>Practice</h1>
        <div className="sectionTitle">
          <Drills />
        </div>
        <div className="blockList">
          {[
            ['Review vocabulary', '/review'],
            ['Placement test', '/test'],
            ['Reading library', '/reading'],
            ['DELF exercises', '/exam'],
            ['Focus timer', '/focus'],
          ].map(([title, to]) => (
            <Link key={to} className="row" to={to}>
              {title}
              <ChevronRight />
            </Link>
          ))}
        </div>
      </div>
    );
  if (!token)
    return (
      <div className="sheet">
        <Link className="solidBtn" to="/classes">
          Connect to a class
        </Link>
      </div>
    );
  if (page === 'curriculum' && teacher) return <Curriculum courses={courses} />;
  if (loading && !courses.length) return <div className="sheet">Loading classes…</div>;
  if (id && !course) return <div className="sheet">Class unavailable</div>;
  const style = course && appearance(course);
  const title =
    page === 'grades'
      ? 'Gradebook'
      : page === 'assignments'
        ? 'Assignments'
        : page === 'calendar'
          ? 'Calendar'
          : course?.name || 'Bonjour, ' + profile?.name.split(' ')[0] + ' !';
  const tasks =
    tab === 'Results'
      ? work.filter((a) => a.completed)
      : !page || (id && tab === 'Overview')
        ? work.filter((a) => !a.completed).slice(0, 5)
        : work;
  return (
    <div className="sheet">
      {preview && <div className="notice">Student preview · submissions disabled</div>}
      <div className="line">
        <h1>{title}</h1>
        {!id && page ? (
          <select value={filter} aria-label="Filter class" onChange={(e) => select(e.target.value)}>
            <option value="">All classes</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        ) : (
          <Link className="outlineBtn" to={id && teacher ? '/classes/' + id : '/classes'}>
            {id && teacher ? 'Manage class' : teacher ? 'Manage classes' : id ? 'My classes' : 'Join a class'}
          </Link>
        )}
      </div>
      {!page && (
        <>
          <div className="line sectionTitle">
            <h2>My classes</h2>
            <Link to={teacher ? '/workspace/curriculum' : '/learn'}>
              {teacher ? 'Assign a lesson' : 'Independent learning'} <ArrowRight size={16} />
            </Link>
          </div>
          <div className="courses">
            {courses.map((c) => (
              <Link
                className="blockList row"
                key={c.id}
                to={'/workspace/course/' + c.id}
              >
                <i className={'art art' + appearance(c).cover} />
                <div>
                  <b>{c.name}</b>
                  <p>{c.work.length} assignments</p>
                </div>
                <ChevronRight />
              </Link>
            ))}
          </div>
          {!courses.length && (
            <Link to="/classes" className="solidBtn">
              {teacher ? 'Create a class' : 'Join a class'}
            </Link>
          )}
        </>
      )}
      {id && course && style && (
        <>
          <div className="row blockList mt-5" style={{ borderLeft: '6px solid ' + style.color }}>
            <i className={'art art' + style.cover} />
            {work.length} assignments{' '}
            {manage && (
              <Link className="textLink" to={'/workspace/preview/' + id}>
                Student preview
              </Link>
            )}
          </div>
          <div className="tabs">
            {[
              'Overview',
              'Announcements',
              'Classwork',
              'Materials',
              ...(manage ? ['Gradebook', 'Settings'] : ['Results']),
              'People',
            ].map((t) => (
              <button key={t} aria-pressed={tab === t} onClick={() => choose(t)}>
                {t}
              </button>
            ))}
          </div>
          {tab === 'People' && manage && <Link className="outlineBtn" to={'/classes/' + id + '?tab=roster'}>Manage roster and print sign-in details</Link>}
          {tab === 'People' && <People id={id} teacher={teacher} />}
          {tab === 'Settings' && manage && (
            <>
              <Invite cls={course} />
              {course.role !== 'co_teacher' && <ClassSettings cls={course} />}
            </>
          )}
          {style.materials
            .filter((m) => tab === 'Materials' || (tab === 'Overview' && m.pinned))
            .map((m, i) => (
              <a className="blockList row" key={i} href={m.url} target="_blank" rel="noreferrer">
                {m.pinned ? 'Pinned · ' : ''}
                {m.title}
                <ArrowRight />
              </a>
            ))}
          {tab === 'Materials' && <Textbooks course={course} preview={preview} />}
        </>
      )}
      {(page === 'grades' || tab === 'Gradebook') &&
        teacher &&
        listed.map((c) => <Gradebook key={c.id} c={c} />)}
      {page === 'calendar' && <Calendar items={work} teacher={teacher} />}
      {page !== 'grades' && ['Overview', 'Classwork', 'Results'].includes(tab) && (
        <>
          <div className="line sectionTitle">
            <h2>
              {tab === 'Results' ? 'Results' : page ? 'Classwork' : teacher ? 'Upcoming work' : 'To do'}
            </h2>
            <button className="textLink" onClick={() => group(!modules)}>
              {modules ? 'By deadline' : 'By module'}
            </button>
          </div>
          {!tasks.length && <p>No work here yet.</p>}
          {Array.from(new Set(tasks.map((a) => (modules ? a.module || 'Other' : '')))).map((m) => (
            <div key={m}>
              {m && <h3 className="my-4">{m}</h3>}
              <div className="blockList">
                {tasks
                  .filter((a) => !m || (a.module || 'Other') === m)
                  .map((a) => (
                    <div className="work" key={a.id}>
                      <Link
                        to={preview ? '/classes/assignment/' + a.id + '?preview=1' : target(a, teacher)}
                        className="row"
                      >
                        <div>
                          <b>{a.title}</b>
                          <p>
                            {courses.find((c) => c.id === a.class_id)?.name} · {date(a.due_at)}
                          </p>
                        </div>
                        <span className="ml-auto">{status(a, manage)}</span>
                        <ChevronRight size={17} />
                      </Link>
                      {manage && <EditWork a={a} />}
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </>
      )}
      {(!page || (id && ['Overview', 'Announcements'].includes(tab))) && (
        <>
          <div className="line sectionTitle">
            <h2>Announcements</h2>
          </div>
          {!listed.some((c) => c.news.length) && <p>No announcements yet.</p>}
          {listed.map((c) =>
            c.news.map((n) => (
              <article key={n.id} className="blockList p-5 mb-3">
                <b>{n.title}</b>
                <p className="whitespace-pre-wrap">
                  {c.name} · {n.body}
                </p>
              </article>
            )),
          )}
        </>
      )}
      {!page && !teacher && (
        <>
          <div className="sectionTitle">
            <h2>Quick practice</h2>
          </div>
          <Drills />
        </>
      )}
    </div>
  );
}
