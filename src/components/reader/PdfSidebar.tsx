import { useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { Bookmark, Download, FileText, Highlighter, List, MessageSquare, Volume2, X } from 'lucide-react';
import {
  ANNOTATION_COLOR_KEYS,
  ANNOTATION_COLORS,
  downloadMarkdownNotes,
  type AnnotationColor,
  type PdfAnnotation,
  type PdfDocumentAnnotations,
} from '../../services/pdfAnnotations';
import { speak } from '../../utils/speech';

export interface OutlineEntry {
  title: string;
  page: number | null;
  level: number;
}

interface PdfSidebarProps {
  open: boolean;
  tab: 'pages' | 'notes';
  onTabChange: (tab: 'pages' | 'notes') => void;
  onClose: () => void;
  pdf: PDFDocumentProxy;
  title: string;
  currentPage: number;
  annotations: PdfDocumentAnnotations;
  onGoToPage: (page: number) => void;
  onJumpToAnnotation: (item: PdfAnnotation) => void;
  onToggleBookmark: (page: number) => void;
}

async function resolveOutlineDestination(pdf: PDFDocumentProxy, dest: unknown): Promise<number | null> {
  try {
    let resolved: unknown = dest;
    if (typeof dest === 'string') {
      resolved = await pdf.getDestination(dest);
    }
    if (!Array.isArray(resolved) || !resolved[0]) return null;
    const index = await pdf.getPageIndex(resolved[0]);
    return Number.isInteger(index) ? index + 1 : null;
  } catch {
    return null;
  }
}

export function PdfSidebar({
  open,
  tab,
  onTabChange,
  onClose,
  pdf,
  title,
  currentPage,
  annotations,
  onGoToPage,
  onJumpToAnnotation,
  onToggleBookmark,
}: PdfSidebarProps) {
  const [outline, setOutline] = useState<OutlineEntry[]>([]);
  const [onlyBookmarks, setOnlyBookmarks] = useState(false);
  const [colorFilter, setColorFilter] = useState<AnnotationColor | 'all'>('all');
  const [noteQuery, setNoteQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function loadOutline() {
      try {
        const raw = await pdf.getOutline();
        if (!raw || !raw.length || cancelled) return;
        const flattened: OutlineEntry[] = [];
        const walk = async (nodes: typeof raw, level: number) => {
          for (const node of nodes) {
            if (cancelled) return;
            const page = await resolveOutlineDestination(pdf, node.dest);
            flattened.push({ title: node.title, page, level });
            if (node.items?.length) await walk(node.items, level + 1);
          }
        };
        await walk(raw, 0);
        if (!cancelled) setOutline(flattened);
      } catch {
        /* Some PDFs have no outline or malformed destinations. */
      }
    }
    void loadOutline();
    return () => { cancelled = true; };
  }, [pdf]);

  const countsByPage = useMemo(() => {
    const map = new Map<number, number>();
    for (const item of annotations.items) {
      map.set(item.page, (map.get(item.page) ?? 0) + 1);
    }
    return map;
  }, [annotations.items]);

  const bookmarkSet = useMemo(() => new Set(annotations.bookmarks), [annotations.bookmarks]);

  const visiblePages = useMemo(() => {
    if (onlyBookmarks) return annotations.bookmarks;
    return Array.from({ length: pdf.numPages }, (_, i) => i + 1);
  }, [annotations.bookmarks, onlyBookmarks, pdf.numPages]);

  const filteredNotes = useMemo(() => {
    const q = noteQuery.trim().toLowerCase();
    return annotations.items
      .filter(item => item.kind !== 'ink')
      .filter(item => colorFilter === 'all' || item.color === colorFilter)
      .filter(item => {
        if (!q) return true;
        const quote = item.kind === 'highlight' ? (item.quote ?? '') : '';
        const note = item.note ?? '';
        return quote.toLowerCase().includes(q) || note.toLowerCase().includes(q) || `page ${item.page}`.includes(q);
      })
      .sort((a, b) => a.page - b.page || a.createdAt - b.createdAt);
  }, [annotations.items, colorFilter, noteQuery]);

  if (!open) return null;

  const studyCount = annotations.items.filter(i => i.kind !== 'ink').length + annotations.bookmarks.length;

  return (
    <>
      <button type="button" className="reader-sidebar-scrim" aria-label="Close study panel" onClick={onClose} />
      <aside className="reader-sidebar" aria-label="Study panel">
        <div className="reader-sidebar-head">
          <div className="reader-sidebar-tabs" role="tablist" aria-label="Study panel sections">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'pages'}
              className={tab === 'pages' ? 'is-active' : ''}
              onClick={() => onTabChange('pages')}
            >
              <FileText size={14} /> Pages
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'notes'}
              className={tab === 'notes' ? 'is-active' : ''}
              onClick={() => onTabChange('notes')}
            >
              <MessageSquare size={14} /> Notes {studyCount > 0 ? `(${studyCount})` : ''}
            </button>
          </div>
          <button type="button" className="reader-icon-button reader-sidebar-close" aria-label="Close study panel" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="reader-sidebar-body">
          {tab === 'pages' ? (
            <>
              {outline.length > 0 && (
                <section className="reader-outline" aria-label="Table of contents">
                  <h3><List size={13} /> Contents</h3>
                  <ul>
                    {outline.map((entry, idx) => (
                      <li key={idx} style={{ paddingLeft: `${Math.min(entry.level, 3) * 12}px` }}>
                        <button
                          type="button"
                          disabled={entry.page === null}
                          onClick={() => entry.page !== null && onGoToPage(entry.page)}
                        >
                          <span>{entry.title}</span>
                          {entry.page !== null && <small>{entry.page}</small>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <div className="reader-sidebar-filter">
                <button
                  type="button"
                  className={!onlyBookmarks ? 'is-active' : ''}
                  onClick={() => setOnlyBookmarks(false)}
                >
                  All ({pdf.numPages})
                </button>
                <button
                  type="button"
                  className={onlyBookmarks ? 'is-active' : ''}
                  onClick={() => setOnlyBookmarks(true)}
                >
                  <Bookmark size={12} /> Bookmarked ({annotations.bookmarks.length})
                </button>
              </div>

              {visiblePages.length === 0 ? (
                <p className="reader-sidebar-empty">No bookmarked pages yet. Click the bookmark icon on any page to save it here.</p>
              ) : (
                <div className="reader-thumb-grid">
                  {visiblePages.map(pageNum => (
                    <PdfThumbCard
                      key={pageNum}
                      pdf={pdf}
                      pageNum={pageNum}
                      active={pageNum === currentPage}
                      bookmarked={bookmarkSet.has(pageNum)}
                      annotationCount={countsByPage.get(pageNum) ?? 0}
                      onSelect={() => onGoToPage(pageNum)}
                      onToggleBookmark={() => onToggleBookmark(pageNum)}
                    />
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="reader-notes-tab">
              <div className="reader-notes-filters">
                <input
                  type="search"
                  aria-label="Filter notes and highlights"
                  placeholder="Filter notes or quotes…"
                  value={noteQuery}
                  onChange={e => setNoteQuery(e.target.value)}
                />
                <div className="reader-swatch-row">
                  <button
                    type="button"
                    className={'reader-filter-chip' + (colorFilter === 'all' ? ' is-active' : '')}
                    onClick={() => setColorFilter('all')}
                  >
                    All
                  </button>
                  {ANNOTATION_COLOR_KEYS.map(colorKey => (
                    <button
                      key={colorKey}
                      type="button"
                      className={'reader-color-dot' + (colorFilter === colorKey ? ' is-active' : '')}
                      aria-label={`Filter ${ANNOTATION_COLORS[colorKey].label}`}
                      style={{
                        backgroundColor: ANNOTATION_COLORS[colorKey].fill,
                        borderColor: ANNOTATION_COLORS[colorKey].stroke,
                      }}
                      onClick={() => setColorFilter(current => current === colorKey ? 'all' : colorKey)}
                    />
                  ))}
                </div>
              </div>

              {annotations.bookmarks.length > 0 && colorFilter === 'all' && !noteQuery.trim() && (
                <div className="reader-notes-bookmarks">
                  {annotations.bookmarks.map(p => (
                    <button key={p} type="button" className="reader-bookmark-pill" onClick={() => onGoToPage(p)}>
                      <Bookmark size={11} fill="currentColor" /> p. {p}
                    </button>
                  ))}
                </div>
              )}

              {filteredNotes.length === 0 ? (
                <p className="reader-sidebar-empty">
                  {annotations.items.some(i => i.kind !== 'ink')
                    ? 'No notes or highlights match this filter.'
                    : 'Select text to highlight or listen, or use the Note tool to pin a study note on any page.'}
                </p>
              ) : (
                <ul className="reader-notes-list">
                  {filteredNotes.map(item => {
                    const color = ANNOTATION_COLORS[item.color];
                    return (
                      <li key={item.id} style={{ borderLeftColor: color.stroke }}>
                        <button type="button" className="reader-note-card" onClick={() => onJumpToAnnotation(item)}>
                          <div className="reader-note-card-meta">
                            <span>
                              {item.kind === 'highlight' ? <Highlighter size={12} /> : <MessageSquare size={12} />}
                              {' '}Page {item.page}
                            </span>
                            <small>{color.label}</small>
                          </div>
                          {item.kind === 'highlight' && item.quote && (
                            <p className="reader-note-quote" lang="fr">« {item.quote} »</p>
                          )}
                          {item.kind === 'highlight' && !item.quote && (
                            <p className="reader-note-quote">Area highlight</p>
                          )}
                          {item.note?.trim() && <p className="reader-note-body">{item.note.trim()}</p>}
                        </button>
                        {item.kind === 'highlight' && item.quote && (
                          <button
                            type="button"
                            className="reader-note-listen"
                            aria-label={`Listen to highlight on page ${item.page}`}
                            title="Listen in French"
                            onClick={() => speak(item.quote!, 'fr-FR')}
                          >
                            <Volume2 size={13} />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="reader-sidebar-footer">
                <button
                  type="button"
                  className="outlineBtn reader-export-md-btn"
                  disabled={!studyCount}
                  onClick={() => downloadMarkdownNotes(title, annotations)}
                >
                  <Download size={14} /> Export notes (.md)
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

function PdfThumbCard({
  pdf,
  pageNum,
  active,
  bookmarked,
  annotationCount,
  onSelect,
  onToggleBookmark,
}: {
  pdf: PDFDocumentProxy;
  pageNum: number;
  active: boolean;
  bookmarked: boolean;
  annotationCount: number;
  onSelect: () => void;
  onToggleBookmark: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '120px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !canvasRef.current) return;
    let disposed = false;
    let task: RenderTask | undefined;
    pdf.getPage(pageNum).then(page => {
      if (disposed || !canvasRef.current) return;
      const base = page.getViewport({ scale: 1 });
      const targetWidth = 104;
      const viewport = page.getViewport({ scale: targetWidth / base.width });
      const canvas = canvasRef.current;
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      task = page.render({ canvas, viewport });
      return task.promise;
    }).catch(() => {});
    return () => {
      disposed = true;
      task?.cancel();
    };
  }, [pageNum, pdf, visible]);

  return (
    <div ref={cardRef} className={'reader-thumb-card' + (active ? ' is-active' : '')}>
      <button type="button" className="reader-thumb-btn" onClick={onSelect} aria-label={`Go to page ${pageNum}`}>
        <div className="reader-thumb-paper">
          <canvas ref={canvasRef} />
        </div>
        <span className="reader-thumb-label">Page {pageNum}</span>
      </button>
      <div className="reader-thumb-meta">
        {annotationCount > 0 && <span className="reader-thumb-badge">{annotationCount}</span>}
        <button
          type="button"
          className={'reader-thumb-bookmark' + (bookmarked ? ' is-active' : '')}
          aria-label={bookmarked ? `Remove bookmark on page ${pageNum}` : `Bookmark page ${pageNum}`}
          onClick={onToggleBookmark}
        >
          <Bookmark size={12} fill={bookmarked ? 'currentColor' : 'none'} />
        </button>
      </div>
    </div>
  );
}
