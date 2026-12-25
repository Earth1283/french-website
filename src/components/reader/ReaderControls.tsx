import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function ReaderButton({ label, onClick, disabled, children }: {
  label: string; onClick: () => void; disabled?: boolean; children: ReactNode;
}) {
  return (
    <button type="button" className="reader-icon-button" aria-label={label} title={label}
      onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

export function ReaderPagination({ unit, position, total, go }: {
  unit: 'page' | 'chapter'; position: number; total: number; go: (position: number) => void;
}) {
  const [edit, setEdit] = useState<string>();
  const draft = edit ?? String(position);
  const label = unit === 'page' ? 'Page' : 'Chapter';

  function submit() {
    const number = Number(draft);
    if (draft.trim() && Number.isInteger(number)) {
      const target = Math.min(total, Math.max(1, number));
      go(target);
    }
    setEdit(undefined);
  }

  return (
    <div className="reader-control-group" aria-label={label + ' navigation'} role="group">
      <ReaderButton label={'Previous ' + unit} onClick={() => go(position - 1)} disabled={position <= 1}>
        <ChevronLeft size={18} />
      </ReaderButton>
      <form className="reader-page-field" onSubmit={event => { event.preventDefault(); submit(); }}>
        <label className="sr-only" htmlFor="reader-position">{label} number</label>
        <input id="reader-position" type="text" inputMode="numeric" pattern="[0-9]*"
          value={draft} onChange={event => setEdit(event.target.value)} onBlur={() => setEdit(undefined)}
          style={{ width: Math.max(2.3, String(total).length * 0.7 + 0.8) + 'rem' }} />
        <span aria-hidden="true">/</span>
        <span aria-label={total + ' ' + unit + 's'}>{total}</span>
      </form>
      <ReaderButton label={'Next ' + unit} onClick={() => go(position + 1)} disabled={position >= total}>
        <ChevronRight size={18} />
      </ReaderButton>
    </div>
  );
}

export function readerArrowKeys(event: KeyboardEvent, position: number, go: (position: number) => void) {
  if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  go(position + (event.key === 'ArrowLeft' ? -1 : 1));
}

export function ReaderLoading({ label }: { label: string }) {
  return <div className="reader-loading" role="status"><span className="reader-loading-page" />{label}</div>;
}

export function ReaderProgressBar({ label, value, max, ratio }: {
  label: string; value: number; max: number; ratio: number;
}) {
  const clamped = Math.min(1, Math.max(0.018, Number.isFinite(ratio) ? ratio : 0));
  return (
    <div
      className="reader-progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={1}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <span
        className="reader-progress-fill"
        style={{ transform: `scaleX(${clamped.toFixed(4)})` }}
      />
    </div>
  );
}
