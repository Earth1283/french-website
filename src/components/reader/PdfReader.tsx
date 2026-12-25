import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Download,
  Eraser,
  FileDown,
  Highlighter,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Minus,
  MousePointer2,
  PanelLeft,
  PenLine,
  Plus,
  RotateCw,
  Search,
  SlidersHorizontal,
  Undo2,
  X,
} from 'lucide-react';
import {
  getDocument,
  GlobalWorkerOptions,
  PasswordResponses,
  PDFDataRangeTransport,
  TextLayer,
} from 'pdfjs-dist';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { classroomApi } from '../../services/classroom';
import {
  ANNOTATION_COLOR_KEYS,
  ANNOTATION_COLORS,
  downloadMarkdownNotes,
  emptyAnnotations,
  getDocAnnotationKey,
  loadPdfAnnotations,
  savePdfAnnotations,
  type AnnotationColor,
  type PdfAnnotation,
  type PdfDocumentAnnotations,
} from '../../services/pdfAnnotations';
import type { ReadingFile } from '../../services/readingLibrary';
import type { RemotePdf } from '../../services/textbooks';
import type { NormalizedRect, PdfRotation } from '../../utils/pdfCoordinates';
import { PdfAnnotationLayer, type ReaderTool } from './PdfAnnotationLayer';
import { PdfSidebar } from './PdfSidebar';
import { ReaderButton, ReaderLoading, ReaderPagination, ReaderProgressBar, readerArrowKeys } from './ReaderControls';

GlobalWorkerOptions.workerSrc = new URL(
  import.meta.env.BASE_URL + 'pdf-resources/pdf.worker.min.mjs',
  window.location.href,
).href;

const zoomLevels = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
type Zoom = 'width' | 'page' | number;
type PageTone = 'original' | 'warm' | 'night';
type PasswordPrompt = { submit: (value: string) => void; incorrect: boolean };

const TONE_LABELS: Record<PageTone, string> = {
  original: 'Original paper',
  warm: 'Warm sepia',
  night: 'Night reading',
};

function canPreloadPdf(): boolean {
  if (typeof navigator === 'undefined') return true;
  type NetworkInfo = { saveData?: boolean; effectiveType?: string };
  const conn = (navigator as { connection?: NetworkInfo }).connection;
  return !conn?.saveData && conn?.effectiveType !== 'slow-2g' && conn?.effectiveType !== '2g';
}

interface CachedSearchItem {
  text: string;
  rect: NormalizedRect;
}

interface SearchMatch {
  page: number;
  rect: NormalizedRect;
}

export default function PdfReader({
  entry,
  remember,
  focusMode = false,
  onToggleFocus,
}: {
  entry: ReadingFile | RemotePdf;
  remember: (position: number) => void;
  focusMode?: boolean;
  onToggleFocus?: () => void;
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [error, setError] = useState('');
  const [prompt, setPrompt] = useState<PasswordPrompt>();
  const [password, setPassword] = useState('');

  useEffect(() => {
    let disposed = false;
    let loading: PDFDocumentLoadingTask | undefined;

    const controller = new AbortController();
    const isLocal = 'file' in entry;
    const size = isLocal ? entry.file.size : entry.size;
    const chunkSize = isLocal ? 1024 * 1024 : 512 * 1024;
    const directThreshold = 4 * 1024 * 1024;
    const allowPreload = canPreloadPdf();
    const chunkCache = new Map<string, Promise<ArrayBuffer>>();
    let activePrefetches = 0;

    const rawRead = (begin: number, end: number) => isLocal
      ? entry.file.slice(begin, end).arrayBuffer()
      : classroomApi.textbookBytes(entry.path, controller.signal, [begin, end]);

    const read = (begin: number, end: number): Promise<ArrayBuffer> => {
      const key = `${begin}-${end}`;
      const hit = chunkCache.get(key);
      if (hit) return hit;
      const promise = rawRead(begin, end).catch(err => {
        chunkCache.delete(key);
        throw err;
      });
      if (chunkCache.size >= 64) {
        const oldest = chunkCache.keys().next().value;
        if (oldest !== undefined) chunkCache.delete(oldest);
      }
      chunkCache.set(key, promise);
      return promise;
    };

    const prefetchNextChunk = (end: number) => {
      if (!allowPreload || isLocal || end >= size || activePrefetches >= 2) return;
      const nextEnd = Math.min(size, end + chunkSize);
      if (chunkCache.has(`${end}-${nextEnd}`)) return;
      activePrefetches += 1;
      read(end, nextEnd).catch(() => {}).finally(() => { activePrefetches -= 1; });
    };

    async function open() {
      const assets = new URL(import.meta.env.BASE_URL + 'pdf-resources/', window.location.href).href;
      if (isLocal && size <= directThreshold) {
        const data = new Uint8Array(await entry.file.arrayBuffer());
        if (disposed) return;
        loading = getDocument({
          data,
          cMapUrl: assets + 'cmaps/',
          standardFontDataUrl: assets + 'standard_fonts/',
          wasmUrl: assets + 'wasm/',
          iccUrl: assets + 'iccs/',
        });
      } else {
        const firstEnd = Math.min(size, chunkSize);
        const data = await read(0, firstEnd);
        if (disposed) return;
        // Give PDF.js the first chunk immediately, then let it request only
        // the ranges needed for visible pages (plus read-ahead prefetching).
        const range = new PDFDataRangeTransport(size, new Uint8Array(data), true);
        range.requestDataRange = (begin, end) => {
          read(begin, end).then(bytes => {
            if (!disposed) {
              range.onDataRange(begin, new Uint8Array(bytes));
              prefetchNextChunk(end);
            }
          }).catch(() => {
            if (!disposed) {
              setError('Couldn’t load this PDF page. Reopen the document to try again.');
              void loading?.destroy().catch(() => {});
            }
          });
        };
        const autoFetch = allowPreload && !isLocal && size <= 16 * 1024 * 1024;
        if (!autoFetch && firstEnd < size) prefetchNextChunk(firstEnd);
        loading = getDocument({
          ...(size <= chunkSize ? { data } : { range, rangeChunkSize: chunkSize, disableAutoFetch: !autoFetch, disableStream: true }),
          cMapUrl: assets + 'cmaps/',
          standardFontDataUrl: assets + 'standard_fonts/',
          wasmUrl: assets + 'wasm/',
          iccUrl: assets + 'iccs/',
        });
      }
      loading.onPassword = (submit: (password: string) => void, reason: number) => {
        if (disposed) return;
        setPassword('');
        setPrompt({ submit, incorrect: reason === PasswordResponses.INCORRECT_PASSWORD });
      };
      const document = await loading.promise;
      if (!disposed) {
        setPrompt(undefined);
        setPdf(document);
      }
    }

    open().catch(() => {
      if (!disposed) setError('We couldn’t open this PDF. The file may be damaged or use an unsupported format.');
    });
    return () => {
      disposed = true;
      controller.abort();
      void loading?.destroy().catch(() => {});
    };
  }, [entry]);

  if (error) return <p className="reader-message" role="alert">{error}</p>;
  if (prompt) return (
    <form className="reader-password" onSubmit={event => {
      event.preventDefault();
      if (!password) return;
      prompt.submit(password);
      setPassword('');
      setPrompt(undefined);
    }}>
      <label htmlFor="reading-pdf-password">PDF password</label>
      {prompt.incorrect && <p role="alert">That password was incorrect. Try again.</p>}
      <input id="reading-pdf-password" type="password" value={password}
        onChange={event => setPassword(event.target.value)} autoFocus required />
      <button className="solidBtn" type="submit">Open PDF</button>
    </form>
  );
  if (!pdf) return <ReaderLoading label="Opening PDF…" />;
  return (
    <PdfPages
      pdf={pdf}
      entry={entry}
      initialPosition={entry.position}
      remember={remember}
      focusMode={focusMode}
      onToggleFocus={onToggleFocus}
    />
  );
}

function PdfPages({
  pdf,
  entry,
  initialPosition,
  remember,
  focusMode,
  onToggleFocus,
}: {
  pdf: PDFDocumentProxy;
  entry: ReadingFile | RemotePdf;
  initialPosition: number;
  remember: (position: number) => void;
  focusMode: boolean;
  onToggleFocus?: () => void;
}) {
  const docKey = useMemo(() => getDocAnnotationKey(entry), [entry]);
  const [page, setPage] = useState(Math.max(1, Math.min(initialPosition, pdf.numPages)));
  const [zoom, setZoom] = useState<Zoom>('width');
  const [rotation, setRotation] = useState<PdfRotation>(0);
  const [tone, setTone] = useState<PageTone>('original');
  const [tool, setTool] = useState<ReaderTool>('select');
  const [activeColor, setActiveColor] = useState<AnnotationColor>('amber');
  const [inkMode, setInkMode] = useState<'pen' | 'marker'>('pen');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'pages' | 'notes'>('pages');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<SearchMatch[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [searching, setSearching] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [exportStatus, setExportStatus] = useState('');
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [annotations, setAnnotations] = useState<PdfDocumentAnnotations>(() => emptyAnnotations(docKey));
  const [annotationsLoaded, setAnnotationsLoaded] = useState(false);
  const [undoStack, setUndoStack] = useState<PdfDocumentAnnotations[]>([]);

  const [view, setView] = useState({ width: 0, height: 0, padding: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionsRef = useRef<HTMLDivElement>(null);
  const searchCacheRef = useRef<Map<number, CachedSearchItem[]>>(new Map());
  const warmedPagesRef = useRef<Set<number>>(new Set());
  const [sizes, setSizes] = useState<Record<number, Size>>({});
  const [scroll, setScroll] = useState(0);
  const current = useRef(page);
  const allowPreload = useMemo(() => canPreloadPdf(), []);

  useEffect(() => {
    let active = true;
    setAnnotationsLoaded(false);
    setUndoStack([]);
    setSelectedAnnotationId(null);
    loadPdfAnnotations(docKey).then(loaded => {
      if (!active) return;
      setAnnotations(loaded);
      setAnnotationsLoaded(true);
    }).catch(() => {
      if (active) setAnnotationsLoaded(true);
    });
    return () => { active = false; };
  }, [docKey]);

  useEffect(() => {
    if (!annotationsLoaded) return;
    void savePdfAnnotations(annotations);
  }, [annotations, annotationsLoaded]);

  useEffect(() => {
    searchCacheRef.current.clear();
    warmedPagesRef.current.clear();
  }, [pdf]);

  useEffect(() => {
    setSizes({});
  }, [rotation]);

  useEffect(() => {
    if (!optionsOpen) return;
    function onDocClick(event: MouseEvent) {
      if (optionsRef.current && !optionsRef.current.contains(event.target as Node)) {
        setOptionsOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [optionsOpen]);

  const measure = useCallback((number: number, size: Size) => {
    setSizes(old => old[number]?.width === size.width && old[number]?.height === size.height
      ? old : { ...old, [number]: size });
  }, []);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    function resize() {
      if (!element) return;
      setView({
        width: element.clientWidth,
        height: element.clientHeight,
        padding: parseFloat(getComputedStyle(element).paddingInlineStart),
      });
    }
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    return () => observer.disconnect();
  }, []);

  const lastRememberedRef = useRef(initialPosition);
  useEffect(() => {
    if (page !== lastRememberedRef.current) {
      lastRememberedRef.current = page;
      remember(page);
    }
  }, [page, remember]);

  // Warm upcoming and just-passed pages in the PDF.js worker so scrolling pulls
  // fewer byte ranges on demand from the server.
  useEffect(() => {
    if (!allowPreload) return;
    let cancelled = false;
    const targets = [page + 1, page + 2, page + 3, page + 4, page + 5, page + 6, page - 1, page - 2]
      .filter(p => p >= 1 && p <= pdf.numPages && !warmedPagesRef.current.has(p));
    if (!targets.length) return;
    const timer = window.setTimeout(async () => {
      for (const target of targets) {
        if (cancelled) return;
        try {
          const pg = await pdf.getPage(target);
          if (cancelled) return;
          const orig = pg.getViewport({ scale: 1, rotation: (pg.rotate + rotation) % 360 });
          measure(target, { width: orig.width, height: orig.height });
          await pg.getOperatorList();
          warmedPagesRef.current.add(target);
        } catch {
          /* Best-effort background warm-up. */
        }
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [allowPreload, measure, page, pdf, rotation]);

  // Estimate unseen pages from the first sheet. Only nearby pages own a
  // canvas and a text layer, even for textbooks with hundreds of pages.
  const layout = useMemo(() => {
    let top = 0;
    return Array.from({ length: pdf.numPages }, (_, i) => {
      const size = sizes[i + 1] ?? sizes[1] ?? { width: 612, height: 792 };
      const scale = pageScale(size, view, zoom);
      const height = size.height * scale;
      const item = { page: i + 1, top, height, scale };
      top += height + 16;
      return item;
    });
  }, [pdf, sizes, view, zoom]);

  const previous = useRef<typeof layout>();
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el || !view.width) return;
    const index = Math.min(current.current - 1, layout.length - 1);
    const before = previous.current?.[index];
    const ratio = before && before.height > 0 ? (el.scrollTop - before.top) / before.height : 0;
    el.scrollTop = layout[index].top + ratio * layout[index].height;
    setScroll(el.scrollTop);
    previous.current = layout;
  }, [layout, view]);

  const go = useCallback((target: number) => {
    const el = stage.current;
    const clamped = Math.max(1, Math.min(pdf.numPages, target));
    if (!el || !layout[clamped - 1]) return;
    el.scrollTo(0, layout[clamped - 1].top);
    current.current = clamped;
    setPage(clamped);
    setScroll(el.scrollTop);
  }, [layout, pdf.numPages]);

  const mutateAnnotations = useCallback((updater: (prev: PdfDocumentAnnotations) => PdfDocumentAnnotations, recordUndo = true) => {
    setAnnotations(prev => {
      if (recordUndo) {
        setUndoStack(stack => [...stack.slice(-29), prev]);
      }
      return updater(prev);
    });
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack(stack => {
      if (!stack.length) return stack;
      const prev = stack[stack.length - 1];
      setAnnotations(prev);
      setSelectedAnnotationId(null);
      return stack.slice(0, -1);
    });
  }, []);

  const handleAddAnnotation = useCallback((item: PdfAnnotation) => {
    mutateAnnotations(prev => ({
      ...prev,
      items: [...prev.items, item],
    }));
  }, [mutateAnnotations]);

  const handleUpdateAnnotation = useCallback((id: string, patch: { color?: AnnotationColor; note?: string }) => {
    mutateAnnotations(prev => ({
      ...prev,
      items: prev.items.map(item => {
        if (item.id !== id) return item;
        if (item.kind === 'highlight') {
          return { ...item, ...(patch.color ? { color: patch.color } : {}), ...(patch.note !== undefined ? { note: patch.note } : {}) };
        }
        if (item.kind === 'note') {
          return { ...item, ...(patch.color ? { color: patch.color } : {}), ...(patch.note !== undefined ? { note: patch.note } : {}) };
        }
        return item;
      }),
    }));
  }, [mutateAnnotations]);

  const handleDeleteAnnotation = useCallback((id: string) => {
    mutateAnnotations(prev => ({
      ...prev,
      items: prev.items.filter(item => item.id !== id),
    }));
  }, [mutateAnnotations]);

  const handleToggleBookmark = useCallback((targetPage: number) => {
    mutateAnnotations(prev => {
      const exists = prev.bookmarks.includes(targetPage);
      const next = exists
        ? prev.bookmarks.filter(p => p !== targetPage)
        : [...prev.bookmarks, targetPage].sort((a, b) => a - b);
      return { ...prev, bookmarks: next };
    });
  }, [mutateAnnotations]);

  const noteNumberById = useMemo(() => {
    const map = new Map<string, number>();
    let n = 0;
    const sorted = [...annotations.items]
      .filter(item => item.kind === 'note' || (item.kind === 'highlight' && item.note?.trim()))
      .sort((a, b) => a.page - b.page || a.createdAt - b.createdAt);
    for (const item of sorted) {
      n += 1;
      map.set(item.id, n);
    }
    return map;
  }, [annotations.items]);

  const annotationsByPage = useMemo(() => {
    const map = new Map<number, PdfAnnotation[]>();
    for (const item of annotations.items) {
      const list = map.get(item.page) ?? [];
      list.push(item);
      map.set(item.page, list);
    }
    return map;
  }, [annotations.items]);

  const bookmarkSet = useMemo(() => new Set(annotations.bookmarks), [annotations.bookmarks]);

  const searchMatchesByPage = useMemo(() => {
    const map = new Map<number, Array<{ rect: NormalizedRect; globalIdx: number }>>();
    searchMatches.forEach((match, globalIdx) => {
      const list = map.get(match.page) ?? [];
      list.push({ rect: match.rect, globalIdx });
      map.set(match.page, list);
    });
    return map;
  }, [searchMatches]);

  // Lazy in-PDF text search across pages with cached normalized boxes.
  useEffect(() => {
    if (!searchOpen) return;
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      setSearchMatches([]);
      setActiveMatchIdx(0);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      const found: SearchMatch[] = [];
      for (let p = 1; p <= pdf.numPages; p++) {
        if (cancelled) return;
        let items = searchCacheRef.current.get(p);
        if (!items) {
          try {
            const pdfPage = await pdf.getPage(p);
            const viewport = pdfPage.getViewport({ scale: 1, rotation: pdfPage.rotate });
            const textContent = await pdfPage.getTextContent();
            items = [];
            for (const raw of textContent.items) {
              if (!('str' in raw) || !raw.str.trim()) continue;
              const [a, b, , , e, f] = raw.transform;
              const fontH = Math.max(8, Math.hypot(a, b), raw.height || 0);
              const rawW = raw.width || fontH * raw.str.length * 0.5;
              const [x1, y1] = viewport.convertToViewportPoint(e, f);
              const [x2, y2] = viewport.convertToViewportPoint(e + rawW, f + fontH);
              const left = Math.min(x1, x2) / viewport.width;
              const top = Math.min(y1, y2) / viewport.height;
              const w = Math.abs(x2 - x1) / viewport.width;
              const h = Math.abs(y2 - y1) / viewport.height;
              items.push({
                text: raw.str,
                rect: {
                  x: Math.max(0, Math.min(1, left)),
                  y: Math.max(0, Math.min(1, top)),
                  w: Math.max(0.01, Math.min(1 - Math.max(0, left), w)),
                  h: Math.max(0.012, Math.min(1 - Math.max(0, top), h)),
                },
              });
            }
            searchCacheRef.current.set(p, items);
          } catch {
            items = [];
          }
        }
        for (const item of items) {
          if (item.text.toLowerCase().includes(q)) {
            found.push({ page: p, rect: item.rect });
          }
        }
      }
      if (!cancelled) {
        setSearchMatches(found);
        setActiveMatchIdx(0);
        setSearching(false);
        if (found[0]) go(found[0].page);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [go, pdf, searchOpen, searchQuery]);

  const jumpToMatch = useCallback((nextIdx: number) => {
    if (!searchMatches.length) return;
    const wrapped = (nextIdx + searchMatches.length) % searchMatches.length;
    setActiveMatchIdx(wrapped);
    go(searchMatches[wrapped].page);
  }, [go, searchMatches]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const inField = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setSearchOpen(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 0);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && !event.shiftKey && !inField) {
        if (undoStack.length) {
          event.preventDefault();
          handleUndo();
        }
        return;
      }

      if (event.key === 'Escape') {
        if (optionsOpen) {
          setOptionsOpen(false);
        } else if (selectedAnnotationId) {
          setSelectedAnnotationId(null);
        } else if (searchOpen) {
          setSearchOpen(false);
        } else if (tool !== 'select') {
          setTool('select');
        }
        return;
      }

      if (inField || event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key.toLowerCase() === 'b') {
        event.preventDefault();
        handleToggleBookmark(current.current);
      } else if (event.key.toLowerCase() === 'f' && onToggleFocus) {
        event.preventDefault();
        onToggleFocus();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleToggleBookmark, handleUndo, onToggleFocus, optionsOpen, searchOpen, selectedAnnotationId, tool, undoStack.length]);

  function updatePage() {
    const el = stage.current!;
    const y = el.scrollTop;
    setScroll(y);
    const active = layout.find(item => item.top + item.height + 8 > y + Math.min(80, item.height / 3)) ?? layout[layout.length - 1];
    current.current = active.page;
    setPage(active.page);
  }

  const last = layout[layout.length - 1];
  const scale = layout[page - 1]?.scale ?? 1;
  function stepZoom(direction: number) {
    const next = direction > 0
      ? zoomLevels.find(level => level > scale + 0.01) ?? zoomLevels[zoomLevels.length - 1]
      : [...zoomLevels].reverse().find(level => level < scale - 0.01) ?? zoomLevels[0];
    setZoom(next);
  }

  async function runExport(action: () => Promise<void> | void, label: string) {
    setExportStatus(label);
    setOptionsOpen(false);
    try {
      await action();
      setExportStatus('');
    } catch {
      setExportStatus('Couldn’t export. Try again.');
      window.setTimeout(() => setExportStatus(''), 3000);
    }
  }

  const studyCount = annotations.items.filter(i => i.kind !== 'ink').length + annotations.bookmarks.length;
  const hasAnyAnnotations = annotations.items.length > 0 || annotations.bookmarks.length > 0;
  const currentBookmarked = bookmarkSet.has(page);

  const cycleTone = () => {
    const order: PageTone[] = ['original', 'warm', 'night'];
    setTone(order[(order.indexOf(tone) + 1) % order.length]);
  };

  return (
    <div className="reader-frame">
      <div className="reader-controls">
        <div className="reader-control-group">
          <button
            type="button"
            className={'reader-icon-button' + (sidebarOpen ? ' is-active' : '')}
            aria-label="Toggle study panel"
            aria-pressed={sidebarOpen}
            title="Pages & notes"
            onClick={() => setSidebarOpen(open => !open)}
          >
            <PanelLeft size={17} />
          </button>
          <ReaderPagination unit="page" position={page} total={pdf.numPages} go={go} />
          <button
            type="button"
            className={'reader-icon-button' + (currentBookmarked ? ' is-active' : '')}
            aria-label={currentBookmarked ? 'Remove bookmark' : 'Bookmark page'}
            aria-pressed={currentBookmarked}
            title={currentBookmarked ? 'Remove bookmark (B)' : 'Bookmark page (B)'}
            onClick={() => handleToggleBookmark(page)}
          >
            <Bookmark size={16} fill={currentBookmarked ? 'currentColor' : 'none'} />
          </button>
        </div>

        <div className="reader-control-group reader-tool-group" role="toolbar" aria-label="Annotation tools">
          <button
            type="button"
            className={'reader-icon-button' + (tool === 'select' ? ' is-active' : '')}
            aria-label="Select text"
            aria-pressed={tool === 'select'}
            title="Select text"
            onClick={() => setTool('select')}
          >
            <MousePointer2 size={16} />
          </button>
          <button
            type="button"
            className={'reader-icon-button' + (tool === 'highlight' ? ' is-active' : '')}
            aria-label="Highlight"
            aria-pressed={tool === 'highlight'}
            title="Highlight text or drag area"
            onClick={() => setTool(t => t === 'highlight' ? 'select' : 'highlight')}
          >
            <Highlighter size={16} />
          </button>
          <button
            type="button"
            className={'reader-icon-button' + (tool === 'note' ? ' is-active' : '')}
            aria-label="Add note"
            aria-pressed={tool === 'note'}
            title="Pin a study note"
            onClick={() => setTool(t => t === 'note' ? 'select' : 'note')}
          >
            <MessageSquarePlus size={16} />
          </button>
          <button
            type="button"
            className={'reader-icon-button' + (tool === 'ink' ? ' is-active' : '')}
            aria-label="Draw"
            aria-pressed={tool === 'ink'}
            title="Draw with pen or marker"
            onClick={() => setTool(t => t === 'ink' ? 'select' : 'ink')}
          >
            <PenLine size={16} />
          </button>
        </div>

        <div className="reader-control-group" role="group" aria-label="PDF zoom">
          <button
            type="button"
            className={'reader-icon-button' + (searchOpen ? ' is-active' : '')}
            aria-label="Search in PDF"
            aria-pressed={searchOpen}
            title="Search (Ctrl+F)"
            onClick={() => {
              setSearchOpen(open => {
                if (!open) window.setTimeout(() => searchInputRef.current?.focus(), 0);
                return !open;
              });
            }}
          >
            <Search size={16} />
          </button>
          <ReaderButton label="Zoom out" onClick={() => stepZoom(-1)} disabled={zoom === zoomLevels[0]}><Minus size={17} /></ReaderButton>
          <select aria-label="Zoom" value={zoom} onChange={event => {
            const value = event.target.value;
            setZoom(value === 'width' || value === 'page' ? value : Number(value));
          }}>
            <option value="width">Fit width</option>
            <option value="page">Fit page</option>
            {zoomLevels.map(level => <option key={level} value={level}>{level * 100}%</option>)}
          </select>
          <ReaderButton label="Zoom in" onClick={() => stepZoom(1)} disabled={zoom === zoomLevels[zoomLevels.length - 1]}><Plus size={17} /></ReaderButton>
          {onToggleFocus && (
            <button
              type="button"
              className={'reader-icon-button' + (focusMode ? ' is-active' : '')}
              aria-label={focusMode ? 'Exit focus view' : 'Focus view'}
              aria-pressed={focusMode}
              title={focusMode ? 'Exit focus view (F)' : 'Focus view (F)'}
              onClick={onToggleFocus}
            >
              {focusMode ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
          )}
          <div className="reader-menu-wrap" ref={optionsRef}>
            <button
              type="button"
              className={'reader-icon-button' + (optionsOpen ? ' is-active' : '')}
              aria-label="Download and view options"
              aria-expanded={optionsOpen}
              title="Download & view options"
              onClick={() => setOptionsOpen(o => !o)}
            >
              <SlidersHorizontal size={16} />
            </button>
            {optionsOpen && (
              <div className="reader-menu-popover" role="menu" aria-label="Download and view options">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setRotation(r => ((r + 90) % 360) as PdfRotation)}
                >
                  <RotateCw size={15} />
                  <span>Rotate page 90°{rotation ? ` (${rotation}°)` : ''}</span>
                </button>
                <button type="button" role="menuitem" onClick={cycleTone}>
                  <span className={'reader-tone-dot tone-' + tone} aria-hidden="true" />
                  <span>Paper: {TONE_LABELS[tone]}</span>
                </button>
                <hr />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void runExport(async () => {
                    const { downloadOriginalPdf } = await import('../../services/pdfExport');
                    await downloadOriginalPdf(entry);
                  }, 'Preparing PDF…')}
                >
                  <Download size={15} />
                  <span>Download original PDF</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!hasAnyAnnotations}
                  onClick={() => void runExport(async () => {
                    const { downloadAnnotatedPdf } = await import('../../services/pdfExport');
                    await downloadAnnotatedPdf(entry, annotations);
                  }, 'Building annotated PDF…')}
                >
                  <FileDown size={15} />
                  <span>Download annotated PDF</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!studyCount}
                  onClick={() => void runExport(() => downloadMarkdownNotes(entry.title, annotations), '')}
                >
                  <MessageSquarePlus size={15} />
                  <span>Export study notes (.md)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {tool !== 'select' && (
        <div className="reader-subbar" role="region" aria-label="Active annotation settings">
          <span className="reader-subbar-label">
            {tool === 'highlight' && 'Highlight'}
            {tool === 'note' && 'Tap page to pin note'}
            {tool === 'ink' && 'Draw'}
            {tool === 'eraser' && 'Tap stroke or highlight to erase'}
          </span>
          {(tool === 'highlight' || tool === 'note' || (tool === 'ink' && inkMode === 'marker')) && (
            <div className="reader-swatch-row">
              {ANNOTATION_COLOR_KEYS.map(colorKey => (
                <button
                  key={colorKey}
                  type="button"
                  className={'reader-color-dot' + (activeColor === colorKey ? ' is-active' : '')}
                  aria-label={`Color ${ANNOTATION_COLORS[colorKey].label}`}
                  aria-pressed={activeColor === colorKey}
                  title={ANNOTATION_COLORS[colorKey].label}
                  style={{
                    backgroundColor: ANNOTATION_COLORS[colorKey].fill,
                    borderColor: ANNOTATION_COLORS[colorKey].stroke,
                  }}
                  onClick={() => setActiveColor(colorKey)}
                />
              ))}
            </div>
          )}
          {tool === 'ink' && (
            <div className="reader-ink-toggle" role="group" aria-label="Ink style">
              <button
                type="button"
                className={inkMode === 'pen' ? 'is-active' : ''}
                aria-pressed={inkMode === 'pen'}
                onClick={() => setInkMode('pen')}
              >
                Pen
              </button>
              <button
                type="button"
                className={inkMode === 'marker' ? 'is-active' : ''}
                aria-pressed={inkMode === 'marker'}
                onClick={() => setInkMode('marker')}
              >
                Marker
              </button>
            </div>
          )}
          <div className="reader-subbar-actions">
            <button
              type="button"
              className={'reader-chip-btn' + (tool === 'eraser' ? ' is-active' : '')}
              aria-label="Eraser"
              aria-pressed={tool === 'eraser'}
              onClick={() => setTool(t => t === 'eraser' ? 'select' : 'eraser')}
            >
              <Eraser size={14} /> Eraser
            </button>
            <button
              type="button"
              className="reader-chip-btn"
              aria-label="Undo last change"
              disabled={!undoStack.length}
              onClick={handleUndo}
            >
              <Undo2 size={14} /> Undo
            </button>
            <button
              type="button"
              className="reader-chip-btn"
              aria-label="Done annotating"
              onClick={() => setTool('select')}
            >
              Done
            </button>
          </div>
        </div>
      )}

      {searchOpen && (
        <div className="reader-subbar reader-searchbar" role="search" aria-label="Search inside PDF">
          <Search size={14} aria-hidden="true" className="reader-search-icon" />
          <input
            ref={searchInputRef}
            type="search"
            aria-label="Search text in PDF"
            placeholder="Find text in document…"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                jumpToMatch(e.shiftKey ? activeMatchIdx - 1 : activeMatchIdx + 1);
              }
            }}
          />
          <span className="reader-search-count" role="status">
            {searching
              ? 'Searching…'
              : !searchQuery.trim()
                ? ''
                : searchMatches.length
                  ? `${activeMatchIdx + 1} / ${searchMatches.length}`
                  : 'No matches'}
          </span>
          <ReaderButton label="Previous match" onClick={() => jumpToMatch(activeMatchIdx - 1)} disabled={!searchMatches.length}>
            <ChevronUp size={15} />
          </ReaderButton>
          <ReaderButton label="Next match" onClick={() => jumpToMatch(activeMatchIdx + 1)} disabled={!searchMatches.length}>
            <ChevronDown size={15} />
          </ReaderButton>
          <ReaderButton label="Close search" onClick={() => setSearchOpen(false)}>
            <X size={15} />
          </ReaderButton>
        </div>
      )}

      <div className="reader-workspace">
        <PdfSidebar
          open={sidebarOpen}
          tab={sidebarTab}
          onTabChange={setSidebarTab}
          onClose={() => setSidebarOpen(false)}
          pdf={pdf}
          title={entry.title}
          currentPage={page}
          annotations={annotations}
          onGoToPage={target => {
            go(target);
            if (window.innerWidth < 860) setSidebarOpen(false);
          }}
          onJumpToAnnotation={item => {
            go(item.page);
            setSelectedAnnotationId(item.id);
            if (window.innerWidth < 860) setSidebarOpen(false);
          }}
          onToggleBookmark={handleToggleBookmark}
        />

        <div
          className="reader-stage reader-pdf-stage"
          role="region"
          aria-label="PDF page viewer"
          tabIndex={0}
          onKeyDown={event => readerArrowKeys(event, page, go)}
          ref={stage}
          onScroll={updatePage}
        >
          {view.width > 0 && (
            <div style={{ position: 'relative', height: last.top + Math.max(last.height, view.height - view.padding * 2) }}>
              {layout.filter(item => item.top + item.height >= scroll - view.height * (allowPreload ? 1.5 : 0.75) &&
                item.top <= scroll + view.height * (allowPreload ? 3.5 : 1.75)).map(item => {
                const pageMatches = searchMatchesByPage.get(item.page) ?? [];
                const activeLocalIdx = pageMatches.findIndex(m => m.globalIdx === activeMatchIdx);
                return (
                  <div key={item.page} style={{ position: 'absolute', top: item.top, width: '100%', height: item.height }}>
                    <PdfSheet
                      pdf={pdf}
                      page={item.page}
                      zoom={zoom}
                      rotation={rotation}
                      tone={tone}
                      view={view}
                      tool={tool}
                      activeColor={activeColor}
                      inkMode={inkMode}
                      annotations={annotationsByPage.get(item.page) ?? []}
                      noteNumberById={noteNumberById}
                      isBookmarked={bookmarkSet.has(item.page)}
                      searchMatches={pageMatches.map(m => m.rect)}
                      activeSearchMatchIndex={activeLocalIdx >= 0 ? activeLocalIdx : null}
                      selectedId={selectedAnnotationId}
                      onSelectAnnotation={setSelectedAnnotationId}
                      onAddAnnotation={handleAddAnnotation}
                      onUpdateAnnotation={handleUpdateAnnotation}
                      onDeleteAnnotation={handleDeleteAnnotation}
                      onToggleBookmark={handleToggleBookmark}
                      measure={measure}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="reader-footer">
        <span role="status">
          Page {page} of {pdf.numPages}
          {exportStatus ? ` · ${exportStatus}` : studyCount > 0 ? ` · ${studyCount} saved` : ''}
        </span>
        <div className="reader-footer-right">
          {studyCount > 0 && (
            <button
              type="button"
              className="reader-footer-link"
              onClick={() => {
                setSidebarTab('notes');
                setSidebarOpen(true);
              }}
            >
              Notes ({studyCount})
            </button>
          )}
          <ReaderProgressBar
            label="PDF reading position"
            value={page}
            max={pdf.numPages}
            ratio={(() => {
              const visibleH = Math.max(1, view.height - view.padding * 2);
              const contentH = last ? last.top + Math.max(last.height, visibleH) : visibleH;
              const maxScroll = Math.max(0, contentH - visibleH);
              return maxScroll <= 1 ? 1 : Math.min(1, Math.max(0, scroll / maxScroll));
            })()}
          />
        </div>
      </div>
    </div>
  );
}

type Size = { width: number; height: number };
type View = Size & { padding: number };

function pageScale(size: Size, view: View, zoom: Zoom) {
  if (typeof zoom === 'number') return zoom;
  const width = (view.width - view.padding * 2) / size.width;
  const height = (view.height - view.padding * 2) / size.height;
  return Math.max(0.05, zoom === 'width' ? width : Math.min(width, height));
}

function PdfSheet({
  pdf,
  page,
  zoom,
  rotation,
  tone,
  view,
  tool,
  activeColor,
  inkMode,
  annotations,
  noteNumberById,
  isBookmarked,
  searchMatches,
  activeSearchMatchIndex,
  selectedId,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onToggleBookmark,
  measure,
}: {
  pdf: PDFDocumentProxy;
  page: number;
  zoom: Zoom;
  rotation: PdfRotation;
  tone: PageTone;
  view: View;
  tool: ReaderTool;
  activeColor: AnnotationColor;
  inkMode: 'pen' | 'marker';
  annotations: PdfAnnotation[];
  noteNumberById: Map<string, number>;
  isBookmarked: boolean;
  searchMatches: NormalizedRect[];
  activeSearchMatchIndex: number | null;
  selectedId: string | null;
  onSelectAnnotation: (id: string | null) => void;
  onAddAnnotation: (item: PdfAnnotation) => void;
  onUpdateAnnotation: (id: string, patch: { color?: AnnotationColor; note?: string }) => void;
  onDeleteAnnotation: (id: string) => void;
  onToggleBookmark: (page: number) => void;
  measure: (page: number, size: Size) => void;
}) {
  const paperRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const [paperSize, setPaperSize] = useState<{ width: number; height: number; scaleFactor: number } | null>(null);
  const [renderState, setRenderState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;
    let drawing: RenderTask | undefined;
    let textLayer: TextLayer | undefined;

    async function draw(target: HTMLDivElement) {
      const pdfPage = await pdf.getPage(page);
      if (disposed) return;
      const totalRotation = (pdfPage.rotate + rotation) % 360;
      const original = pdfPage.getViewport({ scale: 1, rotation: totalRotation });
      measure(page, { width: original.width, height: original.height });
      const viewport = pdfPage.getViewport({ scale: pageScale(original, view, zoom), rotation: totalRotation });
      const output = Math.min(
        window.devicePixelRatio || 1,
        2,
        8192 / Math.max(viewport.width, viewport.height),
        Math.sqrt(16_000_000 / (viewport.width * viewport.height)),
      );
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width * output));
      canvas.height = Math.max(1, Math.floor(viewport.height * output));
      canvas.setAttribute('aria-hidden', 'true');

      const text = document.createElement('div');
      text.className = 'reader-pdf-text';
      drawing = pdfPage.render({ canvas, viewport, transform: [output, 0, 0, output, 0, 0] });
      textLayer = new TextLayer({
        textContentSource: pdfPage.streamTextContent({ includeMarkedContent: true }),
        container: text,
        viewport,
      });
      await Promise.all([drawing.promise, textLayer.render().catch(() => { text.remove(); })]);
      if (disposed) return;
      target.replaceChildren(canvas, text);
      setPaperSize({
        width: viewport.width,
        height: viewport.height,
        scaleFactor: viewport.scale * viewport.userUnit,
      });
      setRenderState('ready');
    }

    draw(host).catch(() => {
      if (!disposed) setRenderState('error');
    });
    return () => {
      disposed = true;
      drawing?.cancel();
      textLayer?.cancel();
    };
  }, [pdf, page, zoom, rotation, view, measure]);

  return (
    <>
      {renderState === 'loading' && <ReaderLoading label="Rendering page…" />}
      {renderState === 'error' && <p className="reader-message" role="alert">This PDF page couldn’t be displayed.</p>}
      <div
        ref={paperRef}
        className="reader-pdf-paper"
        hidden={renderState !== 'ready'}
        style={paperSize ? {
          width: paperSize.width + 'px',
          height: paperSize.height + 'px',
          ['--total-scale-factor' as string]: String(paperSize.scaleFactor),
        } : undefined}
      >
        <div ref={canvasHostRef} className={'reader-pdf-render tone-' + tone} />
        {renderState === 'ready' && (
          <PdfAnnotationLayer
            page={page}
            rotation={rotation}
            tool={tool}
            activeColor={activeColor}
            inkMode={inkMode}
            annotations={annotations}
            noteNumberById={noteNumberById}
            isBookmarked={isBookmarked}
            searchMatches={searchMatches}
            activeSearchMatchIndex={activeSearchMatchIndex}
            selectedId={selectedId}
            paperRef={paperRef}
            onSelectAnnotation={onSelectAnnotation}
            onAddAnnotation={onAddAnnotation}
            onUpdateAnnotation={onUpdateAnnotation}
            onDeleteAnnotation={onDeleteAnnotation}
            onToggleBookmark={onToggleBookmark}
          />
        )}
      </div>
    </>
  );
}
