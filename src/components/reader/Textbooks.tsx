import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeftRight, BookOpen, ChevronRight, Download, FileText, Send, Trash2, Upload } from 'lucide-react';
import { classroomApi } from '../../services/classroom';
import { MAX_CLASS_DOCUMENT_MB } from '../../services/readingLibrary';
import { listTextbooks, type Textbook, type TextbookKind } from '../../services/textbooks';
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
  const location = useLocation();
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [selected, select] = useState('');
  const classId = course?.id || selected;
  const [uploadKind, setUploadKind] = useState<TextbookKind>('textbook');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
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
      setFailure(e instanceof Error ? e.message : 'Could not update class documents.');
    } finally {
      setBusy(false);
      setUploadProgress(null);
    }
  }

  async function downloadBook(book: Textbook) {
    setFailure('');
    try {
      await classroomApi.downloadTextbook(role, book.id, book.title + '.' + book.format);
    } catch {
      setFailure('Could not download this document.');
    }
  }

  async function upload(file: File) {
    const format = file.name.split('.').pop()?.toLowerCase();
    if (format !== 'pdf' && format !== 'epub') throw new Error('Choose a PDF or EPUB.');
    if (file.size > MAX_CLASS_DOCUMENT_MB * 1024 * 1024) {
      throw new Error('Choose a file up to ' + MAX_CLASS_DOCUMENT_MB + ' MB.');
    }
    let title = file.name.replace(/\.[^.]+$/, '').trim() || file.name;
    if (format === 'epub') {
      try {
        const { openEpub } = await import('./epub');
        const book = await openEpub(file);
        title = book.title || title;
        await book.close();
      } catch { throw new Error('Could not open this EPUB. Choose an unprotected book.'); }
    }
    setUploadProgress(0);
    await classroomApi.uploadTextbook(classId, file, title.slice(0, 200), format, uploadKind, fraction => {
      setUploadProgress(Math.round(fraction * 100));
    });
  }

  function renderList(heading: string, items: Textbook[], emptyText?: string) {
    if (!items.length && !emptyText) return null;
    return (
      <section className="reader-saved mb-6" aria-label={heading}>
        <h2>{heading}</h2>
        {items.length > 0 ? (
          <ul>
            {items.map(book => {
              const nextKind: TextbookKind = book.kind === 'reading' ? 'textbook' : 'reading';
              return (
                <li className="reader-saved-row" key={book.id}>
                  <Link className="reader-saved-link" to={'/reading/textbook-' + book.id}>
                    <span className="reader-format-icon">{book.format === 'pdf' ? <FileText /> : <BookOpen />}</span>
                    <span className="reader-saved-title">
                      <strong>{book.title}</strong>
                      <small>{book.className} · {book.format.toUpperCase()} · {(book.size / (1024 * 1024)).toFixed(1)} MB</small>
                    </span>
                    <ChevronRight size={17} />
                  </Link>
                  <ReaderButton label={'Download ' + book.title} onClick={() => void downloadBook(book)}>
                    <Download size={17} />
                  </ReaderButton>
                  {manage && (
                    <>
                      <Link
                        className="reader-icon-button"
                        aria-label={'Assign ' + book.title + ' as reading homework'}
                        title="Assign as reading homework"
                        to="/classes/content/new"
                        state={{
                          kind: 'reading',
                          textbook: book,
                          from: location.pathname,
                          fromLabel: course?.name ?? 'Reading library',
                        }}
                      >
                        <Send size={16} />
                      </Link>
                      <ReaderButton
                        label={'Move ' + book.title + ' to ' + (nextKind === 'reading' ? 'Class readings' : 'Textbooks')}
                        disabled={busy}
                        onClick={() => void change(() => classroomApi.updateTextbook(book.classId, book.id, { kind: nextKind }))}
                      >
                        <ArrowLeftRight size={16} />
                      </ReaderButton>
                      {removing === book.id ? (
                        <div className="reader-remove-confirm">
                          <button className="outlineBtn" onClick={() => setRemoving('')}>Cancel</button>
                          <button className="outlineBtn" disabled={busy} onClick={() => void change(() =>
                            classroomApi.del('/api/teacher/textbooks/class/' + book.classId + '/' + book.id)
                          )}>Remove from class</button>
                        </div>
                      ) : (
                        <ReaderButton label={'Remove ' + book.title} onClick={() => setRemoving(book.id)}>
                          <Trash2 size={17} />
                        </ReaderButton>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        ) : emptyText ? (
          <p className="mt-3 text-sm text-secondary">{emptyText}</p>
        ) : null}
      </section>
    );
  }

  const textbookItems = books.filter(book => book.kind !== 'reading');
  const readingItems = books.filter(book => book.kind === 'reading');

  if (!manage && !course && !books.length && !syncError) return null;

  return (
    <div className="mb-6">
      {manage && (
        <section className="reader-saved mb-6" aria-label="Upload class document">
          <h2>Share a textbook or reading</h2>
          <p className="text-sm text-secondary mt-1">
            {uploadKind === 'textbook'
              ? 'Appears in students’ Tools -> Reading shelf for online study or download.'
              : 'Appears under Class readings and can be assigned as reading homework.'}
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-3">
            <div className="seg-control" role="group" aria-label="Document type">
              <button
                type="button"
                className="seg-item text-[0.82rem] px-3"
                aria-pressed={uploadKind === 'textbook'}
                style={uploadKind === 'textbook' ? { backgroundColor: 'var(--bg-card)', boxShadow: 'var(--shadow-1)' } : undefined}
                onClick={() => setUploadKind('textbook')}
              >
                Textbook
              </button>
              <button
                type="button"
                className="seg-item text-[0.82rem] px-3"
                aria-pressed={uploadKind === 'reading'}
                style={uploadKind === 'reading' ? { backgroundColor: 'var(--bg-card)', boxShadow: 'var(--shadow-1)' } : undefined}
                onClick={() => setUploadKind('reading')}
              >
                Reading
              </button>
            </div>
            {!course && (classes.length ? (
              <select aria-label="Document class" className="ios-input max-w-full" value={selected}
                disabled={busy} onChange={e => select(e.target.value)}>
                <option value="">Choose a class</option>
                {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            ) : <Link to="/classes">Manage classes</Link>)}
            <input hidden ref={input} aria-label="Document file" type="file" accept=".pdf,.epub" onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void change(() => upload(file));
            }} />
            <button className="outlineBtn" disabled={!classId || busy} onClick={() => input.current?.click()}>
              <Upload size={16} />
              {busy
                ? (uploadProgress !== null && uploadProgress < 100 ? `Saving ${uploadProgress}%…` : 'Saving…')
                : `Upload ${uploadKind}`}
            </button>
          </div>
          <p className="text-xs text-muted mt-2">PDF or EPUB, up to {MAX_CLASS_DOCUMENT_MB} MB. Large files upload in chunks automatically.</p>
          {syncError && <p role="alert" className="mt-2 text-sm text-danger">Couldn’t load class documents. <button onClick={() => refresh(n => n + 1)}>Retry</button></p>}
          {failure && <p role="alert" className="mt-2 text-sm text-danger">{failure}</p>}
        </section>
      )}
      {!manage && syncError && <p role="alert" className="mb-3 text-sm text-danger">Couldn’t load class documents. <button onClick={() => refresh(n => n + 1)}>Retry</button></p>}
      {!manage && failure && <p role="alert" className="mb-3 text-sm text-danger">{failure}</p>}
      {renderList('Textbooks', textbookItems, course ? 'No textbooks shared yet.' : undefined)}
      {renderList('Class readings', readingItems)}
    </div>
  );
}
