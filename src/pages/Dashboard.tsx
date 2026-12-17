import { displayedLevel } from '../components/ui/LevelTag';
import { useState, useRef, useEffect, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Home,
  BookOpen,
  BookOpenText,
  GraduationCap,
  BarChart3,
  NotebookPen,
  Settings,
  MessagesSquare,
  PanelLeft,
  Search,
  Bell,
  Moon,
  Sun,
  ArrowRight,
  ChevronRight,
  LibraryBig,
  UserRound,
  ClipboardList,
  CalendarDays,
  Table2,
  Files,
  Plus,
  Menu,
  X,
  AudioLines,
  Timer,
  School,
  type LucideIcon,
} from 'lucide-react';
import { useProgressStore } from '../stores/progressStore';
import { useClassroomStore } from '../stores/classroomStore';
import { useLearningPath } from '../hooks/useLearningPath';
import { UNITS, getAllVocab } from '../data/units';
import { Workspace, useCourseLoader, CourseContext, Notices } from './Workspace';

type Item = [string, string, LucideIcon];
const study: Item[] = [
  ['Learn', '/learn', BookOpen],
  ['Practice', '/workspace/practice', AudioLines],
  ['Vocabulary', '/phrasebook', LibraryBig],
  ['Exam prep', '/exam', GraduationCap],
  ['Progress', '/profile', BarChart3],
];
const tools: Item[] = [
  ['Reading', '/reading', BookOpenText],
  ['Notebook', '/notebook', NotebookPen],
  ['Conversation', '/converse', MessagesSquare],
  ['Focus timer', '/focus', Timer],
];
const classes: Item[] = [
  ['My classes', '/classes', School],
  ['Assignments', '/workspace/assignments', ClipboardList],
  ['Calendar', '/workspace/calendar', CalendarDays],
];
const teaching: Item[] = [
  ['Gradebook', '/workspace/grades', Table2],
  ['Content library', '/classes/content', Files],
  ['Question bank', '/classes/bank', LibraryBig],
];
export function Shell({ children }: { children: ReactNode }) {
  const { pathname: p } = useLocation(),
    { profile, role, token } = useClassroomStore();
  const { darkMode, setDarkMode, isUnit12Unlocked } = useProgressStore();
  const [expanded, expand] = useState(false),
    [small, collapse] = useState(false),
    [open, drawer] = useState(false),
    [box, show] = useState(''),
    [query, search] = useState('');
  useEffect(() => {
    const resize = () => {
      if (innerWidth > 900) drawer(false);
    };
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const dialog = useRef<HTMLDialogElement>(null);
  const teacher = token && role === 'teacher',
    focus = /\/lesson\/|^\/exam\/|^\/classes\/assignment\/|^\/reading\/|^\/test$/.test(p);
  const home: Item = [teacher ? 'Overview' : 'Home', '/', Home];
  const main = [home, ...(token ? classes : []), ...(teacher ? teaching : study)];
  const extra = teacher ? [...study, ...tools] : tools;
  const courseData = useCourseLoader(),
    { courses, error } = courseData;
  useEffect(() => {
    drawer(false);
    expand(false);
    show('');
    window.scrollTo(0, 0);
  }, [p]);
  useEffect(() => {
    if (box) {
      dialog.current?.showModal();
      dialog.current?.querySelector('input')?.focus();
    } else {
      dialog.current?.close();
      search('');
    }
  }, [box]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') drawer(false);
      if (
        !document.getElementById('root')?.inert &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'k'
      ) {
        e.preventDefault();
        show('Search');
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  function nav([name, to, Icon]: Item) {
    const active =
      p === to ||
      (to === '/classes' && /^\/workspace\/(course|preview)\//.test(p)) ||
      (to === '/reading' && p.startsWith('/reading/')) ||
      (to === '/learn' && p.startsWith('/unit')) ||
      (to === '/classes' && p.startsWith('/classes/') && !p.match(/content|bank/));
    return (
      <Link
        key={to}
        title={name}
        aria-label={name}
        aria-current={active ? 'page' : undefined}
        to={to}
        onClick={() => drawer(false)}
      >
        <Icon size={20} />
        <span>{name}</span>
      </Link>
    );
  }
  const matches =
    box === 'Search'
      ? [
          ...main,
          ...extra,
          ['Settings', '/settings'],
          ['Review', '/review'],
          ['Placement test', '/test'],
          ['Join a class', '/classes'],
          ...courses.flatMap((c) => [
            [c.name, '/workspace/course/' + c.id],
            ...c.work.map((a) => [
              a.title || '',
              teacher
                ? '/classes/' + c.id + '/assignments/' + a.id + '/results'
                : '/classes/assignment/' + a.id,
            ]),
          ]),
          ...UNITS.filter((u) => u.slug !== 'slang' || isUnit12Unlocked()).flatMap((u) =>
            u.lessons.map((l) => [l.title, '/unit/' + u.slug + '/lesson/' + l.id]),
          ),
          ...(query
            ? getAllVocab().map((v) => [
                v.french + ' · ' + v.english,
                '/phrasebook?q=' + encodeURIComponent(v.french),
              ])
            : []),
        ]
          .filter(([n]) => String(n).toLowerCase().includes(query.trim().toLowerCase()))
          .slice(0, 30)
      : [];
  return (
    <div
      className={
        'paper ' +
        (small && !focus ? 'compact ' : '') +
        (focus && !expanded ? 'focus ' : '') +
        (open ? 'opened' : '')
      }
    >
      {open && <button className="scrim" aria-label="Close navigation" onClick={() => drawer(false)} />}
      <aside className="rail">
        <Link className="brand" onClick={() => drawer(false)} to="/" aria-label="Bonjour Survival">
          <svg
            viewBox="0 0 48 48"
            width="44"
            fill="none"
            stroke="#192b46"
            strokeWidth="2.4"
            strokeLinejoin="round"
          >
            <path fill="#315d93" d="M3 11Q12 7 23 14V40Q14 34 3 37Z" />
            <path fill="#e75942" d="M45 11Q36 7 23 14V40Q34 34 45 37Z" />
            <path fill="#fffaf1" d="M7 6Q16 6 23 12Q32 6 41 6V32Q32 32 23 38Q16 32 7 32Z" />
            <path d="M23 12V38M11 14L19 17M11 20L19 23M28 17L36 14M28 23L36 20" />
          </svg>
          <span>
            Bonjour
            <br />
            Survival
          </span>
        </Link>
        <nav>
          {main.map(nav)}
          <hr />
          <small>{teacher ? 'Learning' : 'Tools'}</small>
          {extra.map(nav)}
        </nav>
        <div className="railend">
          {import.meta.env.DEV && import.meta.env.VITE_CLASS_PREVIEW && !token && (
            <a href="?demo=student" title="Class preview">
              <GraduationCap size={20} />
              <span>Class preview</span>
            </a>
          )}
          {!token && nav(['Classes', '/classes', School])}
          {nav(['Settings', '/settings', Settings])}
        </div>
      </aside>
      <div
        className="desk"
        ref={(el) => {
          if (el) el.inert = open;
        }}
      >
        {import.meta.env.DEV &&
          import.meta.env.VITE_CLASS_PREVIEW &&
          new URLSearchParams(location.search).has('demo') && (
            <div className="notice text-sm">
              Shared demo · fictional data only　<a href="?demo=student">Student</a> ·{' '}
              <a href="?demo=teacher">Teacher</a> · <a href="/">Exit</a>
            </div>
          )}
        <header className="toolbar">
          <button
            className="desktop"
            aria-label="Toggle sidebar"
            onClick={() => (focus ? expand(!expanded) : collapse(!small))}
          >
            <PanelLeft />
          </button>
          <button className="mobile" aria-label="Open navigation" onClick={() => drawer(true)}>
            <Menu />
          </button>
          <strong>{[...main, ...extra].find((i) => i[1] === p || (i[1] === '/reading' && p.startsWith('/reading/')))?.[0] || 'Bonjour Survival'}</strong>
          <button className="find" aria-label="Search" onClick={() => show('Search')}>
            <Search />
            <span>Search</span>
            <kbd>⌘ K</kbd>
          </button>
          <button aria-label="Toggle dark mode" onClick={() => setDarkMode(!darkMode)}>
            {darkMode ? <Sun /> : <Moon />}
          </button>
          <button
            aria-label="Notifications"
            onClick={() => {
              if (token) courseData.reload();
              show('Notifications');
            }}
          >
            <Bell />
          </button>
          <Link className="portrait" aria-label="Profile" to={token ? '/classes/account' : '/profile'}>
            {profile?.name[0] || <UserRound />}
          </Link>
        </header>
        {error && (
          <div role="status" className="notice">
            {error} <Link to="/learn">Learn independently</Link>
          </div>
        )}
        <CourseContext.Provider value={courseData}>{children}</CourseContext.Provider>
      </div>
      {!focus && (
        <nav className="dock">
          {main.slice(0, 4).map(nav)}
          <button onClick={() => drawer(true)}>
            <Menu size={20} />
            More
          </button>
        </nav>
      )}
      <dialog aria-label={box} className="panel" ref={dialog} onClose={() => show('')}>
        <div className="line">
          <h2>{box}</h2>
          <button aria-label="Close" onClick={() => show('')}>
            <X />
          </button>
        </div>
        {box === 'Search' ? (
          <>
            <input
              autoFocus
              placeholder="Find lessons, words and classes"
              aria-label="Search"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {matches.map(([n, to], i) => (
              <Link className="row" onClick={() => show('')} to={String(to)} key={i}>
                {String(n)}
                <ChevronRight size={16} />
              </Link>
            ))}
            {!matches.length && 'No matches'}
          </>
        ) : box === 'Notifications' ? (
          <Notices courses={courses} />
        ) : null}
      </dialog>
    </div>
  );
}
const drills = [
  ['Conversation', 'Speak French', '/converse'],
  ['Listening', 'Train your ear', '/exam/listening/a1-gare'],
  ['Vocabulary', 'Explore phrases', '/phrasebook'],
  ['Writing', 'Write in French', '/exam/writing/a1-invitation-diner'],
];
export function Drills() {
  return (
    <div className="drills">
      {drills.map(([name, desc, to], i) => (
        <Link to={to} key={name}>
          <i style={{ backgroundPosition: (i % 2 ? '100%' : '0') + ' ' + (i > 1 ? '100%' : '0') }} />
          <div>
            <b>{name}</b>
            <p>{desc}</p>
          </div>
          <ChevronRight size={17} />
        </Link>
      ))}
    </div>
  );
}
export function Dashboard() {
  const { token } = useClassroomStore(),
    { completedLessons: done } = useProgressStore(),
    { path } = useLearningPath();
  const next = path.steps[0];
  if (token) return <Workspace />;
  return (
    <div className="sheet">
      <div className="line greeting">
        <div>
          <h1>
            Bonjour !
            <svg
              width="36"
              height="36"
              viewBox="0 0 36 36"
              fill="none"
              stroke="#dc523e"
              strokeLinecap="round"
              strokeWidth="3.5"
            >
              <path d="M4 15L9 4M12 20L26 10M16 28L29 27" />
            </svg>
          </h1>
          <p>Ready for a little French today?</p>
        </div>
        <Link className="outlineBtn" to="/classes">
          <Plus size={18} />
          Join a class
        </Link>
      </div>
      {next && (
        <section className="cover">
          <div>
            <small>
              <BookOpen size={17} />
              {done.length ? 'Continue learning' : 'Start learning'}
            </small>
            <h2>{next.unit.tagline}</h2>
            <p>
              Unit {UNITS.findIndex((u) => u.id === next.unit.id) + 1} <span>·</span> Lesson{' '}
              {next.unit.lessons.findIndex((l) => l.id === next.lesson.id) + 1} of {next.unit.lessons.length}{' '}
              <span>·</span> {displayedLevel(next.unit).toUpperCase()}
            </p>
            <Link className="solidBtn" to={'/unit/' + next.unit.slug + '/lesson/' + next.lesson.id}>
              {done.length ? 'Continue' : 'Start lesson'} <ArrowRight size={19} />
            </Link>
          </div>
        </section>
      )}
      <div className="line sectionTitle">
        <h2>Quick practice</h2>
        <Link to="/workspace/practice">
          All practice <ArrowRight size={16} />
        </Link>
      </div>
      <Drills />
      <div className="line sectionTitle">
        <h2>Your learning path</h2>
        <Link to="/learn">
          View all units <ArrowRight size={16} />
        </Link>
      </div>
      {!path.steps.length && (
        <Link className="outlineBtn" to="/review">
          Review vocabulary
        </Link>
      )}
      <div className="blockList">
        {Array.from(new Set(path.steps.map((step) => step.unit)))
          .slice(0, 3)
          .map((u, i) => {
            const count = u.lessons.filter((l) => done.includes(l.id)).length;
            return (
              <Link key={u.id} to={'/unit/' + u.slug} className="row">
                <strong className={'number n' + i}>{String(UNITS.findIndex(unit => unit.id === u.id) + 1).padStart(2, '0')}</strong>
                <div>
                  <b>{u.tagline}</b>
                  <p>{u.title}</p>
                </div>
                <span className="meter">
                  {count} / {u.lessons.length} lessons
                  <progress value={count} max={u.lessons.length} />
                </span>
                <ChevronRight size={18} />
              </Link>
            );
          })}
      </div>
    </div>
  );
}
