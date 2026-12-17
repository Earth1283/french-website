import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, ChevronRight, FileText, Trash2, Upload } from 'lucide-react';
import { classroomApi } from '../../services/classroom';
import { MAX_READING_FILE_MB } from '../../services/readingLibrary';
import { listTextbooks, type Textbook } from '../../services/textbooks';
import { useClassroomStore } from '../../stores/classroomStore';
import type { ClassInfo } from '../../types/classroom';
import { ReaderButton } from './ReaderControls';
import '../../styles/reader.css';

export function Textbooks({ course, preview = false }: { course?: ClassInfo; preview?: boolean }) {
  const { token, role, backendUrl, profile } = useClassroomStore();
  if (!token || !role || !profile) return null;
  return <Shelf key={backendUrl + ':' + profile.id + ':' + course?.id} role={role} course={course} preview={preview} />;
}

function Shelf({ role, course, preview }: { role: 'student' | 'teacher'; course?: ClassInfo; preview: boolean }) {
  const manage = role === 'teacher' && !preview;
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [selected, select] = useState('');
  const classId = course?.id || selected;
  const [books, setBooks] = useState<Textbook[]>([]);
  const [failure, setFailure] = useState('');
  const [syncError, setSyncError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState('');
  const [revision, refresh] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    async function sync() {
      if (document.hidden) return;
      try {
        const [items, courses] = await Promise.all([
          listTextbooks(role),
          manage && !course ? classroomApi.get<{ classes: ClassInfo[] }>('/api/teacher/classes') : null,
        ]);
        if (!active) return;
        setBooks(items.filter(book => !course || book.classId === course.id));
        if (courses) {
          const available = courses.classes.filter(c => !c.archived_at);
          setClasses(available);
          if (available.length === 1) select(available[0].id);
        }
        setSyncError(false);
      } catch { if (active) setSyncError(true); }
    }
    void sync();
    const timer = window.setInterval(sync, 15000);
    window.addEventListener('focus', sync);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', sync);
    };
  }, [role, manage, course?.id, revision]);

  async function change(action: () => Promise<unknown>) {
    setBusy(true);
    setFailure('');
    try {
      await action();
      setRemoving('');
      refresh(n => n + 1);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : 'Could not update textbooks.');
    } finally { setBusy(false); }
  }

  async function upload(file: File) {
    const format = file.name.split('.').pop()?.toLowerCase();
    if (format !== 'pdf' && format !== 'epub') throw new Error('Choose a PDF or EPUB.');
    if (file.size > MAX_READING_FILE_MB * 1024 * 1024) throw new Error('Choose a file up to ' + MAX_READING_FILE_MB + ' MB.');
    let title = file.name.replace(/\.[^.]+$/, '').trim() || file.name;
    if (format === 'epub') {
      try {
        const { openEpub } = await import('./epub');
        const book = await openEpub(file);
        title = book.title || title;
        await book.close();
      } catch { throw new Error('Could not open this EPUB. Choose an unprotected book.'); }
    }
    await classroomApi.uploadTextbook(classId, file, title.slice(0, 200), format);
  }

  if (!manage && !course && !books.length && !syncError) return null;
  return (
    <section className="reader-saved mb-6" aria-label="Textbooks">
      <h2>Textbooks</h2>
      {manage && (
        <>
          <p className="text-sm text-secondary mt-1">PDF or EPUB, up to {MAX_READING_FILE_MB} MB. Shared with everyone in {course?.name || 'the selected class'}.</p>
          <div className="flex flex-wrap items-center gap-3 mt-3">
            {!course && (classes.length ? (
              <select aria-label="Textbook class" className="ios-input max-w-full" value={selected}
                disabled={busy} onChange={e => select(e.target.value)}>
                <option value="">Choose a class</option>
                {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            ) : <Link to="/classes">Manage classes</Link>)}
            <input hidden ref={input} aria-label="Textbook file" type="file" accept=".pdf,.epub" onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void change(() => upload(file));
            }} />
            <button className="outlineBtn" disabled={!classId || busy} onClick={() => input.current?.click()}>
              <Upload size={16} /> {busy ? 'Saving…' : 'Upload textbook'}
            </button>
          </div>
        </>
      )}
      {syncError && <p role="alert">Couldn’t load class textbooks. <button onClick={() => refresh(n => n + 1)}>Retry</button></p>}
      {failure && <p role="alert">{failure}</p>}
      {books.length > 0 ? (
        <ul>
          {books.map(book => (
            <li className="reader-saved-row" key={book.id}>
              <Link className="reader-saved-link" to={'/reading/textbook-' + book.id}>
                <span className="reader-format-icon">{book.format === 'pdf' ? <FileText /> : <BookOpen />}</span>
                <span className="reader-saved-title"><strong>{book.title}</strong>
                  <small>{book.className} · {book.format.toUpperCase()}</small>
                </span>
                <ChevronRight size={17} />
              </Link>
              {manage && (removing === book.id ? (
                <div className="reader-remove-confirm">
                  <button className="outlineBtn" onClick={() => setRemoving('')}>Cancel</button>
                  <button className="outlineBtn" disabled={busy} onClick={() => void change(() =>
                    classroomApi.del('/api/teacher/textbooks/class/' + book.classId + '/' + book.id)
                  )}>Remove from class</button>
                </div>
              ) : <ReaderButton label={'Remove ' + book.title} onClick={() => setRemoving(book.id)}><Trash2 size={17} /></ReaderButton>)}
            </li>
          ))}
        </ul>
      ) : course && !syncError && <p className="mt-3 text-sm text-secondary">No textbooks shared yet.</p>}
    </section>
  );
}
