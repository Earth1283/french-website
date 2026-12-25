import { Textbooks } from '../components/reader/Textbooks';
import { openTextbook, type RemotePdf } from '../services/textbooks';
import { classroomApi } from '../services/classroom';
import { useClassroomStore } from '../stores/classroomStore';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpFromLine, BookOpen, ChevronRight, Download, FileText, HardDrive, Trash2 } from 'lucide-react';
import {
  addReadingFile, getReadingFile, listReadingFiles, MAX_READING_FILE_MB, removeReadingFile,
  SAMPLE_WORKBOOK_ID, SAMPLE_WORKBOOK_TITLE, saveReadingPosition, type ReadingFile,
} from '../services/readingLibrary';
import { ReaderButton, ReaderLoading } from '../components/reader/ReaderControls';
import '../styles/reader.css';

const loadPdfReader = () => import('../components/reader/PdfReader');
const PdfReader = lazy(loadPdfReader);
const EpubReader = lazy(() => import('../components/reader/EpubReader'));

export function ReadingLibrary() {
  const { documentId } = useParams();
  const account = useClassroomStore(s => s.backendUrl + ':' + s.role + ':' + s.profile?.id);
  return documentId ? <DocumentReader key={account + documentId} id={documentId} /> : <Library />;
}

function FormatIcon({ format, size = 22 }: { format: ReadingFile['format']; size?: number }) {
  const Icon = format === 'pdf' ? FileText : BookOpen;
  return <Icon size={size} aria-hidden="true" />;
}

function Library() {
  const [entries, setEntries] = useState<ReadingFile[]>();
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const dragDepth = useRef(0);
  const inFlight = useRef(false);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    listReadingFiles().then(files => {
      if (active) setEntries(files);
    }).catch(() => {
      if (active) {
        setEntries([]);
        setError('Your browser couldn’t open the library on this device.');
      }
    });
    return () => { active = false; };
  }, []);

  async function importFile(file: File) {
    if (inFlight.current) return;
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (extension !== 'pdf' && extension !== 'epub') {
      setError('Choose a PDF (.pdf) or EPUB (.epub) file.');
      return;
    }
    if (file.size > MAX_READING_FILE_MB * 1024 * 1024) {
      setError('Choose a file no larger than ' + MAX_READING_FILE_MB + ' MB.');
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError('');
    let title = file.name.slice(0, -(extension.length + 1)).trim() || file.name;
    try {
      if (extension === 'pdf') {
        const header = await file.slice(0, 1024).text();
        if (!header.includes('%PDF-')) throw new Error('Missing PDF header');
      } else {
        const { openEpub } = await import('../components/reader/epub');
        const book = await openEpub(file);
        title = book.title || title;
        await book.close();
      }
    } catch {
      setError(extension === 'pdf'
        ? 'This file doesn’t look like a readable PDF.'
        : 'We couldn’t open this EPUB. The file may be damaged or protected by DRM.');
      setBusy(false);
      inFlight.current = false;
      return;
    }

    if (extension === 'pdf') void loadPdfReader();

    try {
      const entry = await addReadingFile(file, extension, title);
      navigate('/reading/' + entry.id);
    } catch {
      setError('We couldn’t save this file. Check that your browser allows storage and has space available.');
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  async function openSample() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const current = entries ?? await listReadingFiles();
      const existing = current.find(file => file.id === SAMPLE_WORKBOOK_ID || file.title.startsWith('Cahier de lecture'));
      if (existing) {
        navigate('/reading/' + existing.id);
        return;
      }
      const { createSampleFrenchWorkbook } = await import('../services/sampleFrenchPdf');
      const file = await createSampleFrenchWorkbook();
      const entry = await addReadingFile(file, 'pdf', SAMPLE_WORKBOOK_TITLE, SAMPLE_WORKBOOK_ID);
      navigate('/reading/' + entry.id);
    } catch {
      setError('We couldn’t create the sample workbook in this browser.');
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  async function remove(id: string) {
    setError('');
    try {
      await removeReadingFile(id);
      setEntries(files => files?.filter(file => file.id !== id));
      setRemoving(undefined);
      openButton.current?.focus();
    } catch {
      setError('We couldn’t remove this file. Try again.');
    }
  }

  return (
    <div className="sheet reader-library">
      <header className="reader-library-heading">
        <div>
          <h1>Reading library</h1>
          <p>Read your own PDFs and ebooks alongside your French practice.</p>
        </div>
      </header>
      <Textbooks />
      <input type="file" accept=".pdf,.epub,application/pdf,application/epub+zip" aria-label="Choose PDF or EPUB"
        ref={fileInput} className="sr-only" tabIndex={-1} onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void importFile(file);
        }} />
      <section className={'reader-dropzone' + (dragging ? ' is-dragging' : '') + (entries?.length ? ' has-files' : '')}
        aria-label="Import a document" aria-busy={busy}
        onDragEnter={event => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          dragDepth.current++;
          setDragging(true);
        }}
        onDragOver={event => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
        }}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (!dragDepth.current) setDragging(false);
        }}
        onDrop={event => {
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          dragDepth.current = 0;
          setDragging(false);
          if (inFlight.current) return;
          if (event.dataTransfer.files.length === 1) void importFile(event.dataTransfer.files[0]);
          else setError('Add one document at a time.');
        }}>
        <div className="reader-drop-icon" aria-hidden="true"><ArrowUpFromLine size={25} /></div>
        <div>
          <h2>{dragging ? 'Drop your file here' : 'Open a document'}</h2>
          <p>Drop a PDF or EPUB here, up to {MAX_READING_FILE_MB} MB.</p>
        </div>
        <div className="reader-dropzone-actions">
          <button type="button" className={entries?.length ? 'outlineBtn' : 'solidBtn'}
            onClick={() => fileInput.current?.click()} disabled={busy} ref={openButton}>Choose a file</button>
          <button type="button" className="outlineBtn"
            onMouseEnter={() => void loadPdfReader()}
            onFocus={() => void loadPdfReader()}
            onClick={() => void openSample()} disabled={busy}>Open sample workbook</button>
        </div>
      </section>
      {busy && <p className="reader-library-feedback" role="status">Adding your document…</p>}
      {error && <p className="reader-library-feedback is-error" role="alert">{error}</p>}
      {!entries && <p className="reader-library-feedback" role="status">Loading your library…</p>}
      {Boolean(entries?.length) && (
        <section className="reader-saved" aria-labelledby="reader-saved-heading">
          <h2 id="reader-saved-heading">Your documents</h2>
          <ul>
            {entries?.map(entry => (
              <li key={entry.id} className="reader-saved-row">
                <Link className="reader-saved-link" to={'/reading/' + entry.id}
                  onMouseEnter={() => { if (entry.format === 'pdf') void loadPdfReader(); }}
                  onFocus={() => { if (entry.format === 'pdf') void loadPdfReader(); }}>
                  <span className="reader-format-icon"><FormatIcon format={entry.format} /></span>
                  <span className="reader-saved-title">
                    <strong>{entry.title}</strong>
                    <small>{entry.format.toUpperCase()} <span aria-hidden="true">·</span> {entry.format === 'pdf' ? 'Page' : 'Chapter'} {entry.position}</small>
                  </span>
                  <ChevronRight size={18} className="reader-row-arrow" aria-hidden="true" />
                </Link>
                {removing === entry.id ? (
                  <div className="reader-remove-confirm" role="group" aria-label={'Remove ' + entry.title + '?'}>
                    <button type="button" className="outlineBtn" onClick={() => setRemoving(undefined)}>Cancel</button>
                    <button type="button" className="outlineBtn" onClick={() => void remove(entry.id)}>Remove</button>
                  </div>
                ) : (
                  <ReaderButton label={'Remove ' + entry.title} onClick={() => setRemoving(entry.id)}><Trash2 size={17} /></ReaderButton>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="reader-device-note"><HardDrive size={15} aria-hidden="true" /> Personal files and reading positions are saved in this browser.</p>
    </div>
  );
}

function DocumentReader({ id }: { id: string }) {
  const { role, backendUrl, profile } = useClassroomStore();
  const shared = id.startsWith('textbook-');
  const key = 'reading:' + backendUrl + ':' + profile?.id + ':' + id;
  const [entry, setEntry] = useState<ReadingFile | RemotePdf | null | undefined>();
  const [error, setError] = useState('');
  const [positionError, setPositionError] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const remember = useCallback((position: number) => {
    if (shared) {
      try { localStorage.setItem(key, String(position)); setPositionError(false); }
      catch { setPositionError(true); }
      return;
    }
    saveReadingPosition(id, position).then(() => setPositionError(false)).catch(() => setPositionError(true));
  }, [id, shared, key]);

  useEffect(() => {
    const controller = new AbortController();
    const result = shared && role
      ? openTextbook(id.slice('textbook-'.length), role, key, controller.signal)
      : getReadingFile(id);
    result.then(file => {
      if (!controller.signal.aborted) setEntry(file ?? null);
    }).catch(() => {
      if (!controller.signal.aborted) setError(shared
        ? 'This textbook is unavailable. Check your classroom connection and enrollment.'
        : 'Your browser couldn’t open the library on this device.');
    });
    return () => controller.abort();
  }, [id, key, shared, role]);

  function downloadDocument() {
    if (!entry) return;
    if ('file' in entry) {
      const url = URL.createObjectURL(entry.file);
      const link = document.createElement('a');
      link.href = url;
      link.download = entry.title + '.' + entry.format;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } else if (shared && role) {
      void classroomApi.downloadTextbook(role, id.slice('textbook-'.length), entry.title + '.' + entry.format);
    } else if (entry.format === 'pdf') {
      void import('../services/pdfExport').then(m => m.downloadOriginalPdf(entry));
    }
  }

  return (
    <div className={'reader-document' + (focusMode ? ' is-focus' : '')}>
      <header className="reader-document-header">
        <div className="reader-document-header-top">
          <Link to="/reading" className="reader-back"><ArrowLeft size={17} /> Reading library</Link>
          {entry && (entry.format === 'pdf' || 'file' in entry) && (
            <button type="button" className="outlineBtn reader-download-btn" onClick={downloadDocument}>
              <Download size={15} /> Download
            </button>
          )}
        </div>
        {entry && !focusMode && (
          <div className="reader-document-title">
            <span className="reader-format-icon"><FormatIcon format={entry.format} /></span>
            <div>
              <h1 title={entry.title}>{entry.title}</h1>
              <p>{entry.format.toUpperCase()}</p>
            </div>
          </div>
        )}
      </header>
      {error ? <p role="alert" className="reader-message">{error}</p>
        : entry === null ? <p role="alert" className="reader-message">This document is no longer in your library on this device.</p>
        : !entry ? <ReaderLoading label="Opening document…" />
        : (
          <Suspense fallback={<ReaderLoading label="Opening document…" />}>
            {entry.format === 'pdf' ? (
              <PdfReader
                entry={entry}
                remember={remember}
                focusMode={focusMode}
                onToggleFocus={() => setFocusMode(f => !f)}
              />
            ) : <EpubReader entry={entry} remember={remember} />}
          </Suspense>
        )}
      {positionError && <p className="reader-library-feedback is-error" role="status">Your reading position couldn’t be saved.</p>}
    </div>
  );
}
