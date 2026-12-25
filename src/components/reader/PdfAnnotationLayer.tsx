import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { Bookmark, BookOpen, Check, Copy, MessageSquarePlus, Trash2, Volume2, X } from 'lucide-react';
import {
  ANNOTATION_COLOR_KEYS,
  ANNOTATION_COLORS,
  createAnnotationId,
  type AnnotationColor,
  type HighlightAnnotation,
  type NoteAnnotation,
  type PdfAnnotation,
} from '../../services/pdfAnnotations';
import {
  hitTestRects,
  hitTestStroke,
  mergeSelectionRects,
  pageToViewPoint,
  pageToViewRect,
  pointsToSvgPath,
  viewToPagePoint,
  viewToPageRect,
  type NormalizedPoint,
  type NormalizedRect,
  type PdfRotation,
} from '../../utils/pdfCoordinates';
import { speak } from '../../utils/speech';

export type ReaderTool = 'select' | 'highlight' | 'note' | 'ink' | 'eraser';

interface PendingSelection {
  rects: NormalizedRect[];
  viewAnchor: NormalizedPoint;
  quote: string;
}

interface PdfAnnotationLayerProps {
  page: number;
  rotation: PdfRotation;
  tool: ReaderTool;
  activeColor: AnnotationColor;
  inkMode: 'pen' | 'marker';
  annotations: PdfAnnotation[];
  noteNumberById: Map<string, number>;
  isBookmarked: boolean;
  searchMatches: NormalizedRect[];
  activeSearchMatchIndex: number | null;
  selectedId: string | null;
  paperRef: RefObject<HTMLDivElement | null>;
  onSelectAnnotation: (id: string | null) => void;
  onAddAnnotation: (item: PdfAnnotation) => void;
  onUpdateAnnotation: (id: string, patch: { color?: AnnotationColor; note?: string }) => void;
  onDeleteAnnotation: (id: string) => void;
  onToggleBookmark: (page: number) => void;
}

function normalizedFromClient(clientX: number, clientY: number, container: HTMLElement): NormalizedPoint {
  const rect = container.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return [0, 0];
  return [
    Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)),
    Math.min(1, Math.max(0, (clientY - rect.top) / rect.height)),
  ];
}

function clampPercent(value: number, min: number, max: number): string {
  return Math.min(max, Math.max(min, value * 100)).toFixed(2) + '%';
}

export function PdfAnnotationLayer({
  page,
  rotation,
  tool,
  activeColor,
  inkMode,
  annotations,
  noteNumberById,
  isBookmarked,
  searchMatches,
  activeSearchMatchIndex,
  selectedId,
  paperRef,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onToggleBookmark,
}: PdfAnnotationLayerProps) {
  const [selection, setSelection] = useState<PendingSelection | null>(null);
  const [copied, setCopied] = useState(false);
  const [draftRect, setDraftRect] = useState<NormalizedRect | null>(null);
  const [draftStroke, setDraftStroke] = useState<NormalizedPoint[] | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const dragStartRef = useRef<NormalizedPoint | null>(null);
  const drawingRef = useRef(false);
  const erasingRef = useRef(false);
  const strokeRef = useRef<NormalizedPoint[]>([]);

  const selectedItem = selectedId ? annotations.find(item => item.id === selectedId) ?? null : null;

  useEffect(() => {
    if (selectedItem && (selectedItem.kind === 'highlight' || selectedItem.kind === 'note')) {
      setNoteDraft(selectedItem.note ?? '');
    }
  }, [selectedItem]);

  useEffect(() => {
    if (tool !== 'select') setSelection(null);
  }, [tool]);

  const readCurrentSelection = useCallback((): PendingSelection | null => {
    const paper = paperRef.current;
    const sel = window.getSelection();
    if (!paper || !sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const quote = sel.toString().replace(/\s+/g, ' ').trim();
    if (!quote) return null;
    const range = sel.getRangeAt(0);
    if (!paper.contains(range.startContainer) && !paper.contains(range.endContainer)) return null;
    const containerRect = paper.getBoundingClientRect();
    const viewRects = mergeSelectionRects(Array.from(range.getClientRects()), containerRect);
    if (!viewRects.length) return null;
    const first = viewRects[0];
    const pageRects = viewRects.map(r => viewToPageRect(r, rotation));
    return {
      rects: pageRects,
      viewAnchor: [first.x + first.w / 2, first.y],
      quote,
    };
  }, [paperRef, rotation]);

  const commitHighlight = useCallback((pending: PendingSelection, color: AnnotationColor, openEditor: boolean) => {
    const item: HighlightAnnotation = {
      id: createAnnotationId(),
      kind: 'highlight',
      page,
      color,
      rects: pending.rects,
      quote: pending.quote,
      note: '',
      createdAt: Date.now(),
    };
    onAddAnnotation(item);
    window.getSelection()?.removeAllRanges();
    setSelection(null);
    if (openEditor) onSelectAnnotation(item.id);
  }, [onAddAnnotation, onSelectAnnotation, page]);

  useEffect(() => {
    const paper = paperRef.current;
    if (!paper) return;

    function handleMouseUp(event: MouseEvent) {
      if ((event.target as Element | null)?.closest('.reader-popover, .reader-note-pin, .reader-corner-bookmark')) return;
      if (tool !== 'select' && tool !== 'highlight') return;

      const pending = readCurrentSelection();
      if (pending) {
        if (tool === 'highlight') {
          commitHighlight(pending, activeColor, false);
        } else {
          setSelection(pending);
          onSelectAnnotation(null);
        }
        return;
      }

      if (tool === 'select') {
        setSelection(null);
        const [vx, vy] = normalizedFromClient(event.clientX, event.clientY, paper!);
        const hit = [...annotations].reverse().find(item => {
          if (item.kind === 'highlight') {
            return hitTestRects(item.rects.map(r => pageToViewRect(r, rotation)), vx, vy);
          }
          if (item.kind === 'ink') {
            return hitTestStroke(item.points.map(([px, py]) => pageToViewPoint(px, py, rotation)), vx, vy, 0.016);
          }
          return false;
        });
        if (hit) {
          onSelectAnnotation(hit.id);
        } else if (selectedId) {
          onSelectAnnotation(null);
        }
      }
    }

    paper.addEventListener('mouseup', handleMouseUp);
    return () => paper.removeEventListener('mouseup', handleMouseUp);
  }, [activeColor, annotations, commitHighlight, onSelectAnnotation, paperRef, readCurrentSelection, rotation, selectedId, tool]);

  function eraseAt(vx: number, vy: number) {
    const hit = [...annotations].reverse().find(item => {
      if (item.kind === 'ink') {
        return hitTestStroke(item.points.map(([px, py]) => pageToViewPoint(px, py, rotation)), vx, vy, 0.022);
      }
      if (item.kind === 'highlight') {
        return hitTestRects(item.rects.map(r => pageToViewRect(r, rotation)), vx, vy, 0.008);
      }
      if (item.kind === 'note') {
        const [nx, ny] = pageToViewPoint(item.x, item.y, rotation);
        return Math.hypot(vx - nx, vy - ny) <= 0.032;
      }
      return false;
    });
    if (hit) onDeleteAnnotation(hit.id);
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const paper = paperRef.current;
    if (!paper) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;

    const pt = normalizedFromClient(event.clientX, event.clientY, paper);

    if (tool === 'note') {
      event.preventDefault();
      event.stopPropagation();
      const [px, py] = viewToPagePoint(pt[0], pt[1], rotation);
      const item: NoteAnnotation = {
        id: createAnnotationId(),
        kind: 'note',
        page,
        color: activeColor,
        x: px,
        y: py,
        note: '',
        createdAt: Date.now(),
      };
      onAddAnnotation(item);
      onSelectAnnotation(item.id);
      return;
    }

    if (tool === 'highlight') {
      event.preventDefault();
      event.stopPropagation();
      dragStartRef.current = pt;
      setDraftRect({ x: pt[0], y: pt[1], w: 0, h: 0 });
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    if (tool === 'ink') {
      event.preventDefault();
      event.stopPropagation();
      drawingRef.current = true;
      strokeRef.current = [pt];
      setDraftStroke([pt]);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    if (tool === 'eraser') {
      event.preventDefault();
      event.stopPropagation();
      erasingRef.current = true;
      eraseAt(pt[0], pt[1]);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const paper = paperRef.current;
    if (!paper) return;
    const pt = normalizedFromClient(event.clientX, event.clientY, paper);

    if (tool === 'highlight' && dragStartRef.current) {
      const [sx, sy] = dragStartRef.current;
      setDraftRect({
        x: Math.min(sx, pt[0]),
        y: Math.min(sy, pt[1]),
        w: Math.abs(pt[0] - sx),
        h: Math.abs(pt[1] - sy),
      });
      return;
    }

    if (tool === 'ink' && drawingRef.current) {
      const prev = strokeRef.current[strokeRef.current.length - 1];
      if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) >= 0.002) {
        const next = [...strokeRef.current, pt];
        strokeRef.current = next;
        setDraftStroke(next);
      }
      return;
    }

    if (tool === 'eraser' && erasingRef.current) {
      eraseAt(pt[0], pt[1]);
    }
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (tool === 'highlight' && dragStartRef.current) {
      const finalRect = draftRect;
      dragStartRef.current = null;
      setDraftRect(null);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      if (finalRect && finalRect.w > 0.012 && finalRect.h > 0.008) {
        const pageRect = viewToPageRect(finalRect, rotation);
        onAddAnnotation({
          id: createAnnotationId(),
          kind: 'highlight',
          page,
          color: activeColor,
          rects: [pageRect],
          createdAt: Date.now(),
        });
      }
      return;
    }

    if (tool === 'ink' && drawingRef.current) {
      drawingRef.current = false;
      const viewPoints = strokeRef.current;
      strokeRef.current = [];
      setDraftStroke(null);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      if (viewPoints.length > 0) {
        onAddAnnotation({
          id: createAnnotationId(),
          kind: 'ink',
          page,
          color: inkMode === 'pen' ? 'ink' : activeColor,
          width: inkMode === 'pen' ? 0.0032 : 0.018,
          points: viewPoints.map(([vx, vy]) => viewToPagePoint(vx, vy, rotation)),
          createdAt: Date.now(),
        });
      }
      return;
    }

    if (tool === 'eraser' && erasingRef.current) {
      erasingRef.current = false;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  }

  function saveNoteDraft() {
    if (!selectedItem || (selectedItem.kind !== 'highlight' && selectedItem.kind !== 'note')) return;
    if ((selectedItem.note ?? '') !== noteDraft) {
      onUpdateAnnotation(selectedItem.id, { note: noteDraft });
    }
  }

  function inspectorAnchor(): NormalizedPoint {
    if (!selectedItem) return [0.5, 0.2];
    if (selectedItem.kind === 'note') {
      return pageToViewPoint(selectedItem.x, selectedItem.y, rotation);
    }
    if (selectedItem.kind === 'highlight' && selectedItem.rects[0]) {
      const vr = pageToViewRect(selectedItem.rects[0], rotation);
      return [vr.x + vr.w / 2, vr.y + vr.h];
    }
    if (selectedItem.kind === 'ink' && selectedItem.points[0]) {
      return pageToViewPoint(selectedItem.points[0][0], selectedItem.points[0][1], rotation);
    }
    return [0.5, 0.2];
  }

  const interactiveOverlay = tool === 'note' || tool === 'ink' || tool === 'eraser' || tool === 'highlight';
  const anchor = inspectorAnchor();

  return (
    <div className="reader-ann-container">
      <button
        type="button"
        className={'reader-corner-bookmark' + (isBookmarked ? ' is-active' : '')}
        aria-label={isBookmarked ? `Remove bookmark from page ${page}` : `Bookmark page ${page}`}
        aria-pressed={isBookmarked}
        title={isBookmarked ? 'Bookmarked' : 'Bookmark page'}
        onClick={event => {
          event.stopPropagation();
          onToggleBookmark(page);
        }}
      >
        <Bookmark size={14} fill={isBookmarked ? 'currentColor' : 'none'} />
      </button>

      <svg className="reader-ann-svg" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
        {searchMatches.map((match, idx) => {
          const r = pageToViewRect(match, rotation);
          const active = idx === activeSearchMatchIndex;
          return (
            <rect
              key={`search-${idx}`}
              x={r.x * 1000}
              y={r.y * 1000}
              width={r.w * 1000}
              height={r.h * 1000}
              rx={4}
              className={active ? 'reader-search-match is-active' : 'reader-search-match'}
            />
          );
        })}

        {annotations.map(item => {
          if (item.kind === 'highlight') {
            const fill = ANNOTATION_COLORS[item.color].fill;
            const stroke = ANNOTATION_COLORS[item.color].stroke;
            const isSelected = item.id === selectedId;
            return item.rects.map((rect, idx) => {
              const r = pageToViewRect(rect, rotation);
              return (
                <rect
                  key={`${item.id}-${idx}`}
                  x={r.x * 1000}
                  y={r.y * 1000}
                  width={Math.max(4, r.w * 1000)}
                  height={Math.max(6, r.h * 1000)}
                  rx={4}
                  fill={fill}
                  fillOpacity={0.36}
                  stroke={isSelected ? stroke : 'none'}
                  strokeWidth={isSelected ? 3 : 0}
                  style={{ mixBlendMode: 'multiply' }}
                />
              );
            });
          }
          if (item.kind === 'ink') {
            const viewPoints = item.points.map(([px, py]) => pageToViewPoint(px, py, rotation));
            const color = item.color === 'ink' ? '#192b46' : ANNOTATION_COLORS[item.color].fill;
            const opacity = item.color === 'ink' ? 0.88 : 0.44;
            return (
              <path
                key={item.id}
                d={pointsToSvgPath(viewPoints, 1000)}
                fill="none"
                stroke={color}
                strokeOpacity={opacity}
                strokeWidth={Math.max(2, item.width * 1000)}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          }
          return null;
        })}

        {draftRect && draftRect.w > 0 && draftRect.h > 0 && (
          <rect
            x={draftRect.x * 1000}
            y={draftRect.y * 1000}
            width={draftRect.w * 1000}
            height={draftRect.h * 1000}
            rx={4}
            fill={ANNOTATION_COLORS[activeColor].fill}
            fillOpacity={0.32}
            stroke={ANNOTATION_COLORS[activeColor].stroke}
            strokeWidth={2.5}
            strokeDasharray="8 5"
          />
        )}

        {draftStroke && draftStroke.length > 0 && (
          <path
            d={pointsToSvgPath(draftStroke, 1000)}
            fill="none"
            stroke={inkMode === 'pen' ? '#192b46' : ANNOTATION_COLORS[activeColor].fill}
            strokeOpacity={inkMode === 'pen' ? 0.88 : 0.44}
            strokeWidth={inkMode === 'pen' ? 3.2 : 18}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>

      {interactiveOverlay && (
        <div
          className={`reader-ann-capture tool-${tool}`}
          aria-hidden="true"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
      )}

      {annotations.map(item => {
        if (item.kind === 'note') {
          const [vx, vy] = pageToViewPoint(item.x, item.y, rotation);
          const color = ANNOTATION_COLORS[item.color];
          const num = noteNumberById.get(item.id) ?? 1;
          return (
            <button
              key={item.id}
              type="button"
              className={'reader-note-pin' + (selectedId === item.id ? ' is-selected' : '')}
              aria-label={`Open note ${num} on page ${page}`}
              title={item.note.trim() || `Note ${num}`}
              style={{
                left: clampPercent(vx, 3, 97),
                top: clampPercent(vy, 3, 97),
                backgroundColor: color.fill,
                borderColor: color.stroke,
              }}
              onClick={event => {
                event.stopPropagation();
                if (tool === 'eraser') {
                  onDeleteAnnotation(item.id);
                } else {
                  onSelectAnnotation(selectedId === item.id ? null : item.id);
                }
              }}
            >
              {num}
            </button>
          );
        }
        if (item.kind === 'highlight' && item.note?.trim() && item.rects[0]) {
          const vr = pageToViewRect(item.rects[0], rotation);
          const color = ANNOTATION_COLORS[item.color];
          const num = noteNumberById.get(item.id);
          return (
            <button
              key={`chip-${item.id}`}
              type="button"
              className={'reader-note-pin is-small' + (selectedId === item.id ? ' is-selected' : '')}
              aria-label={`Open highlight note on page ${page}`}
              title={item.note.trim()}
              style={{
                left: clampPercent(vr.x + vr.w + 0.012, 3, 97),
                top: clampPercent(vr.y + vr.h / 2, 3, 97),
                backgroundColor: color.fill,
                borderColor: color.stroke,
              }}
              onClick={event => {
                event.stopPropagation();
                if (tool === 'eraser') onDeleteAnnotation(item.id);
                else onSelectAnnotation(selectedId === item.id ? null : item.id);
              }}
            >
              {num ?? '•'}
            </button>
          );
        }
        return null;
      })}

      {selection && tool === 'select' && (
        <div
          className="reader-popover reader-selection-bar"
          role="toolbar"
          aria-label="Selection study actions"
          style={{
            left: clampPercent(selection.viewAnchor[0], 28, 72),
            top: selection.viewAnchor[1] > 0.14
              ? `calc(${(selection.viewAnchor[1] * 100).toFixed(2)}% - 10px)`
              : `calc(${(selection.viewAnchor[1] * 100).toFixed(2)}% + 26px)`,
            transform: selection.viewAnchor[1] > 0.14 ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
          }}
          onMouseDown={e => e.stopPropagation()}
          onMouseUp={e => e.stopPropagation()}
        >
          <div className="reader-swatch-row">
            {ANNOTATION_COLOR_KEYS.map(colorKey => (
              <button
                key={colorKey}
                type="button"
                className="reader-color-dot"
                aria-label={`Highlight ${ANNOTATION_COLORS[colorKey].label}`}
                title={`Highlight ${ANNOTATION_COLORS[colorKey].label}`}
                style={{
                  backgroundColor: ANNOTATION_COLORS[colorKey].fill,
                  borderColor: ANNOTATION_COLORS[colorKey].stroke,
                }}
                onClick={() => commitHighlight(selection, colorKey, false)}
              />
            ))}
          </div>
          <span className="reader-popover-sep" aria-hidden="true" />
          <button
            type="button"
            className="reader-popover-btn"
            aria-label="Highlight and add note"
            title="Highlight & add note"
            onClick={() => commitHighlight(selection, activeColor, true)}
          >
            <MessageSquarePlus size={15} />
            <span>Note</span>
          </button>
          <button
            type="button"
            className="reader-popover-btn"
            aria-label="Listen in French"
            title="Listen in French"
            onClick={() => speak(selection.quote, 'fr-FR')}
          >
            <Volume2 size={15} />
            <span>Listen</span>
          </button>
          <a
            className="reader-popover-btn"
            href={`#/phrasebook?q=${encodeURIComponent(selection.quote.slice(0, 60))}`}
            target="_blank"
            rel="noreferrer"
            title="Look up in Phrasebook"
            aria-label="Look up in Phrasebook"
          >
            <BookOpen size={15} />
          </a>
          <button
            type="button"
            className="reader-popover-btn"
            aria-label="Copy selected text"
            title="Copy"
            onClick={() => {
              navigator.clipboard?.writeText(selection.quote).then(() => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1400);
              }).catch(() => {});
            }}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}
          </button>
        </div>
      )}

      {selectedItem && (
        <div
          className="reader-popover reader-inspector"
          role="dialog"
          aria-label="Annotation editor"
          style={{
            left: clampPercent(anchor[0], 30, 70),
            top: anchor[1] > 0.65
              ? `calc(${(anchor[1] * 100).toFixed(2)}% - 14px)`
              : `calc(${(anchor[1] * 100).toFixed(2)}% + 18px)`,
            transform: anchor[1] > 0.65 ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
          }}
          onMouseDown={e => e.stopPropagation()}
          onMouseUp={e => e.stopPropagation()}
        >
          <div className="reader-inspector-head">
            <span>{selectedItem.kind === 'note' ? `Note · Page ${page}` : selectedItem.kind === 'ink' ? 'Drawing stroke' : `Highlight · Page ${page}`}</span>
            <div className="reader-inspector-actions">
              <button
                type="button"
                className="reader-popover-btn is-danger"
                aria-label="Delete annotation"
                title="Delete"
                onClick={() => {
                  onDeleteAnnotation(selectedItem.id);
                  onSelectAnnotation(null);
                }}
              >
                <Trash2 size={14} />
              </button>
              <button
                type="button"
                className="reader-popover-btn"
                aria-label="Close annotation editor"
                title="Close"
                onClick={() => {
                  saveNoteDraft();
                  onSelectAnnotation(null);
                }}
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {selectedItem.kind !== 'ink' && (
            <div className="reader-swatch-row">
              {ANNOTATION_COLOR_KEYS.map(colorKey => (
                <button
                  key={colorKey}
                  type="button"
                  className={'reader-color-dot' + (selectedItem.color === colorKey ? ' is-active' : '')}
                  aria-label={`Change color to ${ANNOTATION_COLORS[colorKey].label}`}
                  style={{
                    backgroundColor: ANNOTATION_COLORS[colorKey].fill,
                    borderColor: ANNOTATION_COLORS[colorKey].stroke,
                  }}
                  onClick={() => onUpdateAnnotation(selectedItem.id, { color: colorKey })}
                />
              ))}
            </div>
          )}

          {selectedItem.kind === 'highlight' && selectedItem.quote && (
            <div className="reader-inspector-quote">
              <p lang="fr">« {selectedItem.quote.slice(0, 220)}{selectedItem.quote.length > 220 ? '…' : ''} »</p>
              <button
                type="button"
                className="reader-popover-btn"
                aria-label="Listen to highlighted text"
                title="Listen in French"
                onClick={() => speak(selectedItem.quote!, 'fr-FR')}
              >
                <Volume2 size={14} />
              </button>
            </div>
          )}

          {(selectedItem.kind === 'note' || selectedItem.kind === 'highlight') && (
            <div className="reader-inspector-note">
              <textarea
                aria-label="Study note"
                placeholder="Write a note, translation, or question…"
                rows={3}
                value={noteDraft}
                autoFocus={selectedItem.kind === 'note' && !selectedItem.note}
                onChange={e => setNoteDraft(e.target.value)}
                onBlur={saveNoteDraft}
                onKeyDown={e => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    saveNoteDraft();
                    onSelectAnnotation(null);
                  }
                  if (e.key === 'Escape') {
                    saveNoteDraft();
                    onSelectAnnotation(null);
                  }
                }}
              />
              <button
                type="button"
                className="outlineBtn reader-save-note-btn"
                onClick={() => {
                  saveNoteDraft();
                  onSelectAnnotation(null);
                }}
              >
                Done
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
