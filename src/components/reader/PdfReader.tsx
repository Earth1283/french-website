import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { getDocument, GlobalWorkerOptions, PasswordResponses, TextLayer } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { ReadingFile } from '../../services/readingLibrary';
import { ReaderButton, ReaderLoading, ReaderPagination, readerArrowKeys } from './ReaderControls';

GlobalWorkerOptions.workerSrc = workerUrl;

const zoomLevels = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
type Zoom = 'width' | 'page' | number;
type PasswordPrompt = { submit: (value: string) => void; incorrect: boolean };

export default function PdfReader({ entry, remember }: {
  entry: ReadingFile; remember: (position: number) => void;
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [error, setError] = useState('');
  const [prompt, setPrompt] = useState<PasswordPrompt>();
  const [password, setPassword] = useState('');

  useEffect(() => {
    let disposed = false;
    let loading: PDFDocumentLoadingTask | undefined;

    async function open() {
      const data = await entry.file.arrayBuffer();
      if (disposed) return;
      const assets = new URL(import.meta.env.BASE_URL + 'pdf-resources/', window.location.href).href;
      loading = getDocument({
        data,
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
      void loading?.destroy().catch(() => {});
    };
  }, [entry.file]);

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
  const [page, setPage] = useState(Math.min(initialPosition, pdf.numPages));
  const [zoom, setZoom] = useState<Zoom>('width');
  const [view, setView] = useState({ width: 0, height: 0, padding: 0 });
  const [renderState, setRenderState] = useState<'loading' | 'ready' | 'error'>('loading');
  const stage = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const scale = useRef(1);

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

  useEffect(() => {
    const element = sheet.current;
    if (!element || !view.width || !view.height) return;
    let disposed = false;
    let drawing: RenderTask | undefined;
    let textLayer: TextLayer | undefined;

    async function draw(target: HTMLDivElement) {
      const pdfPage = await pdf.getPage(page);
      if (disposed) return;
      const original = pdfPage.getViewport({ scale: 1 });
      const fitWidth = (view.width - view.padding * 2) / original.width;
      const fitHeight = (view.height - view.padding * 2) / original.height;
      scale.current = typeof zoom === 'number' ? zoom : Math.max(0.05, zoom === 'width' ? fitWidth : Math.min(fitWidth, fitHeight));
      const viewport = pdfPage.getViewport({ scale: scale.current });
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
  }, [pdf, page, zoom, view]);

  function go(target: number) {
    if (target < 1 || target > pdf.numPages || target === page) return;
    setRenderState('loading');
    stage.current?.scrollTo(0, 0);
    setPage(target);
  }

  function stepZoom(direction: number) {
    const next = direction > 0
      ? zoomLevels.find(level => level > scale.current + 0.01) ?? zoomLevels[zoomLevels.length - 1]
      : [...zoomLevels].reverse().find(level => level < scale.current - 0.01) ?? zoomLevels[0];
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
        tabIndex={0} onKeyDown={event => readerArrowKeys(event, page, go)} ref={stage}>
        {renderState === 'loading' && <ReaderLoading label="Rendering page…" />}
        {renderState === 'error' && <p className="reader-message" role="alert">This PDF page couldn’t be displayed.</p>}
        <div ref={sheet} hidden={renderState !== 'ready'} />
      </div>
      <div className="reader-footer">
        <span role="status">Page {page} of {pdf.numPages}</span>
        <progress aria-label="PDF reading position" max={pdf.numPages} value={page} />
      </div>
    </div>
  );
}
