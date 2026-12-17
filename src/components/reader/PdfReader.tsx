import { useEffect, useRef, useState, useLayoutEffect, useMemo, useCallback } from 'react';
import { Minus, Plus } from 'lucide-react';
import { getDocument, PDFDataRangeTransport, GlobalWorkerOptions, PasswordResponses, TextLayer } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { classroomApi } from '../../services/classroom';
import type { RemotePdf } from '../../services/textbooks';
import type { ReadingFile } from '../../services/readingLibrary';
import { ReaderButton, ReaderLoading, ReaderPagination, readerArrowKeys } from './ReaderControls';

GlobalWorkerOptions.workerSrc = workerUrl;

const zoomLevels = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
type Zoom = 'width' | 'page' | number;
type PasswordPrompt = { submit: (value: string) => void; incorrect: boolean };

export default function PdfReader({ entry, remember }: {
  entry: ReadingFile | RemotePdf; remember: (position: number) => void;
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [error, setError] = useState('');
  const [prompt, setPrompt] = useState<PasswordPrompt>();
  const [password, setPassword] = useState('');

  useEffect(() => {
    let disposed = false;
    let loading: PDFDocumentLoadingTask | undefined;

    const controller = new AbortController();
    const size = 'file' in entry ? entry.file.size : entry.size;
    const read = (begin: number, end: number) => 'file' in entry
      ? entry.file.slice(begin, end).arrayBuffer()
      : classroomApi.textbookBytes(entry.path, controller.signal, [begin, end]);
    const chunkSize = 32 * 1024;

    async function open() {
      const data = await read(0, Math.min(size, chunkSize));
      if (disposed) return;
      const assets = new URL(import.meta.env.BASE_URL + 'pdf-resources/', window.location.href).href;
      // Give PDF.js the first chunk immediately, then let it request only
      // the ranges needed for the visible pages, including linearized files.
      const range = new PDFDataRangeTransport(size, new Uint8Array(data), true);
      range.requestDataRange = (begin, end) => {
        read(begin, end).then(bytes => {
          if (!disposed) range.onDataRange(begin, new Uint8Array(bytes));
        }).catch(() => {
          if (!disposed) {
            setError('Couldn’t load this PDF page. Reopen the document to try again.');
            void loading?.destroy().catch(() => {});
          }
        });
      };
      loading = getDocument({
        ...(size <= chunkSize ? { data } : { range, rangeChunkSize: chunkSize, disableAutoFetch: true, disableStream: true }),
        cMapUrl: assets + 'cmaps/',
        standardFontDataUrl: assets + 'standard_fonts/',
        wasmUrl: assets + 'wasm/',
        iccUrl: assets + 'iccs/',
      });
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
  return <PdfPages pdf={pdf} initialPosition={entry.position} remember={remember} />;
}

function PdfPages({ pdf, initialPosition, remember }: {
  pdf: PDFDocumentProxy; initialPosition: number; remember: (position: number) => void;
}) {
  const [page, setPage] = useState(Math.max(1, Math.min(initialPosition, pdf.numPages)));
  const [zoom, setZoom] = useState<Zoom>('width');
  const [view, setView] = useState({ width: 0, height: 0, padding: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState<Record<number, Size>>({});
  const [scroll, setScroll] = useState(0);
  const current = useRef(page);
  const measure = useCallback((number: number, size: Size) => {
    setSizes(old => old[number]?.width === size.width && old[number]?.height === size.height
      ? old : { ...old, [number]: size });
  }, []);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    function resize() {
      if (!element) return;
      setView({ width: element.clientWidth, height: element.clientHeight,
        padding: parseFloat(getComputedStyle(element).paddingInlineStart) });
    }
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    return () => observer.disconnect();
  }, []);

  useEffect(() => { remember(page); }, [page, remember]);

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
    const index = current.current - 1;
    const before = previous.current?.[index];
    const ratio = before ? (el.scrollTop - before.top) / before.height : 0;
    el.scrollTop = layout[index].top + ratio * layout[index].height;
    setScroll(el.scrollTop);
    previous.current = layout;
  }, [layout, view]);

  function go(target: number) {
    const el = stage.current;
    if (!el || !layout[target - 1]) return;
    el.scrollTo(0, layout[target - 1].top);
    current.current = target;
    setPage(target);
    setScroll(el.scrollTop);
  }

  function updatePage() {
    const el = stage.current!;
    const y = el.scrollTop;
    setScroll(y);
    const active = layout.find(item => item.top + item.height + 8 > y + Math.min(80, item.height / 3)) ?? layout[layout.length - 1];
    current.current = active.page;
    setPage(active.page);
  }

  const last = layout[layout.length - 1];
  const scale = layout[page - 1].scale;
  function stepZoom(direction: number) {
    const next = direction > 0
      ? zoomLevels.find(level => level > scale + 0.01) ?? zoomLevels[zoomLevels.length - 1]
      : [...zoomLevels].reverse().find(level => level < scale - 0.01) ?? zoomLevels[0];
    setZoom(next);
  }

  return (
    <div className="reader-frame">
      <div className="reader-controls">
        <ReaderPagination unit="page" position={page} total={pdf.numPages} go={go} />
        <div className="reader-control-group" role="group" aria-label="PDF zoom">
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
        </div>
      </div>
      <div className="reader-stage reader-pdf-stage" role="region" aria-label="PDF page viewer"
        tabIndex={0} onKeyDown={event => readerArrowKeys(event, page, go)} ref={stage} onScroll={updatePage}>
        {view.width > 0 && (
          <div style={{ position: 'relative', height: last.top + Math.max(last.height, view.height - view.padding * 2) }}>
            {layout.filter(item => item.top + item.height >= scroll - view.height * 0.6 &&
              item.top <= scroll + view.height * 1.6).map(item => (
              <div key={item.page} style={{ position: 'absolute', top: item.top, width: '100%', height: item.height }}>
                <PdfSheet pdf={pdf} page={item.page} zoom={zoom} view={view} measure={measure} />
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="reader-footer">
        <span role="status">Page {page} of {pdf.numPages}</span>
        <progress aria-label="PDF reading position" max={pdf.numPages} value={page} />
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

function PdfSheet({ pdf, page, zoom, view, measure }: {
  pdf: PDFDocumentProxy; page: number; zoom: Zoom; view: View; measure: (page: number, size: Size) => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const [renderState, setRenderState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    const element = sheet.current;
    if (!element) return;
    let disposed = false;
    let drawing: RenderTask | undefined;
    let textLayer: TextLayer | undefined;

    async function draw(target: HTMLDivElement) {
      const pdfPage = await pdf.getPage(page);
      if (disposed) return;
      const original = pdfPage.getViewport({ scale: 1 });
      measure(page, { width: original.width, height: original.height });
      const viewport = pdfPage.getViewport({ scale: pageScale(original, view, zoom) });
      const output = Math.min(window.devicePixelRatio || 1, 2, 8192 / Math.max(viewport.width, viewport.height),
        Math.sqrt(16_000_000 / (viewport.width * viewport.height)));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width * output));
      canvas.height = Math.max(1, Math.floor(viewport.height * output));
      canvas.setAttribute('aria-hidden', 'true');

      const paper = document.createElement('div');
      paper.className = 'reader-pdf-paper';
      paper.style.width = viewport.width + 'px';
      paper.style.height = viewport.height + 'px';
      paper.style.setProperty('--total-scale-factor', String(viewport.scale * viewport.userUnit));
      const text = document.createElement('div');
      text.className = 'reader-pdf-text';
      paper.append(canvas, text);
      drawing = pdfPage.render({ canvas, viewport, transform: [output, 0, 0, output, 0, 0] });
      textLayer = new TextLayer({ textContentSource: pdfPage.streamTextContent({ includeMarkedContent: true }),
        container: text, viewport });
      await Promise.all([drawing.promise, textLayer.render().catch(() => { text.remove(); })]);
      if (disposed) return;
      target.replaceChildren(paper);
      setRenderState('ready');
    }

    draw(element).catch(() => {
      if (!disposed) setRenderState('error');
    });
    return () => {
      disposed = true;
      drawing?.cancel();
      textLayer?.cancel();
    };
  }, [pdf, page, zoom, view, measure]);

  return (
    <>
      {renderState === 'loading' && <ReaderLoading label="Rendering page…" />}
      {renderState === 'error' && <p className="reader-message" role="alert">This PDF page couldn’t be displayed.</p>}
      <div ref={sheet} hidden={renderState !== 'ready'} />
    </>
  );
}
