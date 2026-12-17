import { CEFR_LEVELS, type CefrLevel } from '../../types';

const descriptions = {
  A1: 'Beginner', A2: 'Elementary', B1: 'Intermediate',
  B2: 'Upper intermediate', C1: 'Advanced', C2: 'Proficient',
};

interface CefrSliderProps {
  label: string;
  value: CefrLevel;
  onChange: (level: CefrLevel) => void;
}

export function CefrSlider({ label, value, onChange }: CefrSliderProps) {
  const index = CEFR_LEVELS.indexOf(value);
  const last = CEFR_LEVELS.length - 1;
  const position = `${100 * index / last}%`;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-1">
        <span className="text-sm font-medium text-primary">{label}</span>
        <span className="text-xs font-semibold text-[var(--accent)]">{value} · {descriptions[value]}</span>
      </div>
      <div className="relative h-9 mx-[8.333%] flex items-center">
        <div className="h-1.5 w-full rounded-full bg-[var(--hairline)]">
          <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: position }} />
        </div>
        {CEFR_LEVELS.map((level, i) => (
          <span key={level} className="absolute size-2 -translate-x-1/2 rounded-full"
            style={{ left: `${100 * i / last}%`, background: i <= index ? 'var(--accent)' : 'var(--text-muted)' }} />
        ))}
        <input type="range" min={0} max={last} step={1} value={index}
          aria-label={label + ' CEFR level'} aria-valuetext={value + ', ' + descriptions[value]}
          onChange={e => onChange(CEFR_LEVELS[e.target.valueAsNumber])}
          className="peer absolute -inset-x-2 h-full w-[calc(100%+1rem)] cursor-pointer opacity-0" />
        <span style={{ left: position }}
          className="pointer-events-none absolute size-5 -translate-x-1/2 rounded-full border-[3px] border-white bg-[var(--accent)] shadow-md peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--accent)] peer-active:scale-110" />
      </div>
      <div className="grid grid-cols-6 -mt-1">
        {CEFR_LEVELS.map(level => (
          <button key={level} type="button" tabIndex={-1} aria-label={label + ' ' + level}
            aria-pressed={value === level} onClick={() => onChange(level)}
            className="h-7 text-xs font-semibold cursor-pointer rounded-full text-muted aria-pressed:bg-[var(--accent-tint)] aria-pressed:text-[var(--accent)]">
            {level}
          </button>
        ))}
      </div>
    </div>
  );
}
