import { useEffect, useRef, useState } from 'react';
import { List, Minus, Plus } from 'lucide-react';
import type { ReadingFile } from '../../services/readingLibrary';
import { openEpub } from './epub';
import { ReaderButton, ReaderLoading, ReaderPagination, ReaderProgressBar, readerArrowKeys } from './ReaderControls';

type Book = Awaited<ReturnType<typeof openEpub>>;
type Location = { position: number; anchor: string };

export default function EpubReader({ entry, remember }: {
  entry: ReadingFile; remember: (position: number) => void;
}) {
  const [book, setBook] = useState<Book>();
  const [error, setError] = useState(false);

  useEffect(() => {
    let disposed = false;
    let opened: Book | undefined;
    openEpub(entry.file).then(result => {
      if (disposed) return result.close();
      opened = result;
      setBook(result);
    }).catch(() => {
      if (!disposed) setError(true);
    });
    return () => {
      disposed = true;
      void opened?.close().catch(() => {});
    };
  }, [entry.file]);

  if (error) return <p className="reader-message" role="alert">We couldn’t open this EPUB. The file may be damaged or protected by DRM.</p>;
  if (!book) return <ReaderLoading label="Opening EPUB…" />;
  return <EpubChapters book={book} initialPosition={entry.position} remember={remember} />;
}

function EpubChapters({ book, initialPosition, remember }: {
  book: Book; initialPosition: number; remember: (position: number) => void;
}) {
  const total = book.chapters.length;
  const [location, setLocation] = useState<Location>({ position: Math.min(initialPosition, total), anchor: '' });
  const { position, anchor } = location;
  const [fontSize, setFontSize] = useState(1.1);
  const [chapterScrollRatio, setChapterScrollRatio] = useState(0);
  const [status, setStatus] = useState<'opening' | 'ready' | 'error'>('opening');
  const stage = useRef<HTMLDivElement>(null);
  const article = useRef<HTMLElement>(null);

  useEffect(() => { remember(position); }, [position, remember]);

  useEffect(() => {
    const element = article.current;
    if (!element) return;
    const controller = new AbortController();
    let cleanup: (() => void) | undefined;
    book.readChapter(position, controller.signal).then(chapter => {
      if (controller.signal.aborted) {
        chapter.dispose();
        return;
      }
      cleanup = chapter.dispose;
      element.lang = chapter.lang;
      element.dir = chapter.dir;
      element.replaceChildren(chapter.fragment);
      setStatus('ready');
    }).catch(() => {
      if (!controller.signal.aborted) setStatus('error');
    });
    return () => {
      controller.abort();
      cleanup?.();
    };
  }, [book, position]);

  useEffect(() => {
    if (status !== 'ready') return;
    const target = [...(article.current?.querySelectorAll<HTMLElement>('[data-epub-anchor]') ?? [])]
      .find(element => element.dataset.epubAnchor === anchor);
    if (target && stage.current) {
      stage.current.scrollTop += target.getBoundingClientRect().top - stage.current.getBoundingClientRect().top - 16;
    } else {
      stage.current?.scrollTo(0, 0);
    }
    const el = stage.current;
    if (el) {
      const max = el.scrollHeight - el.clientHeight;
      setChapterScrollRatio(max <= 1 ? 1 : Math.min(1, Math.max(0, el.scrollTop / max)));
    }
  }, [status, location, anchor]);

  function go(target: number, anchor = '') {
    if (target < 1 || target > total) return;
    if (target !== position) setStatus('opening');
    setLocation({ position: target, anchor });
  }

  return (
    <div className="reader-frame">
      <div className="reader-controls">
        <ReaderPagination unit="chapter" position={position} total={total} go={go} />
        <label className="reader-contents">
          <List size={17} />
          <select aria-label="Chapter contents" value={position} onChange={event => go(Number(event.target.value))}>
            {book.chapters.map((chapter, index) => <option key={index} value={index + 1}>{chapter.title}</option>)}
          </select>
        </label>
        <div className="reader-control-group reader-type-controls" role="group" aria-label="EPUB text size">
          <ReaderButton label="Decrease text size" onClick={() => setFontSize(size => size - 0.1)} disabled={fontSize <= 0.91}>
            <Minus size={17} />
          </ReaderButton>
          <span aria-hidden="true">Aa</span>
          <ReaderButton label="Increase text size" onClick={() => setFontSize(size => size + 0.1)} disabled={fontSize >= 1.69}>
            <Plus size={17} />
          </ReaderButton>
        </div>
      </div>
      <div className="reader-stage reader-epub-stage" role="region" aria-label="EPUB chapter viewer" tabIndex={0} ref={stage}
        onScroll={event => {
          const el = event.currentTarget;
          const max = el.scrollHeight - el.clientHeight;
          setChapterScrollRatio(max <= 1 ? 1 : Math.min(1, Math.max(0, el.scrollTop / max)));
        }}
        onKeyDown={event => readerArrowKeys(event, position, go)}>
        {status === 'opening' && <ReaderLoading label="Opening chapter…" />}
        {status === 'error' && <p className="reader-message" role="alert">This chapter couldn’t be displayed.</p>}
        <article className="reader-epub-paper" hidden={status !== 'ready'} ref={article} style={{ fontSize: fontSize + 'rem' }}
          onClick={event => {
            if (!(event.target instanceof Element)) return;
            const link = event.target.closest<HTMLAnchorElement>('a[data-epub-chapter]');
            if (!link) return;
            event.preventDefault();
            go(Number(link.dataset.epubChapter), link.dataset.epubTarget);
          }} />
      </div>
      <div className="reader-footer">
        <span role="status">Chapter {position} of {total}</span>
        <ReaderProgressBar
          label="EPUB reading position"
          value={position}
          max={total}
          ratio={(position - 1 + chapterScrollRatio) / Math.max(1, total)}
        />
      </div>
    </div>
  );
}
