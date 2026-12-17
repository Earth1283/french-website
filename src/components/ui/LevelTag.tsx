import type { Unit } from '../../types';

import { LESSON_META } from '../../data/lessonMeta';

export function displayedLevel(unit: Unit) {
  if (unit.level === 'a1-a2' && unit.lessons.every(l => LESSON_META[l.id]?.cefr === 'a2')) return 'a2';
  if (unit.level === 'a2-b1' && unit.lessons.every(l => LESSON_META[l.id]?.cefr === 'b1')) return 'b1';
  return unit.level;
}

const ADVANCED_TAGS = [
  { level: 'a2-b1', label: 'A2→B1', className: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300' },
  { level: 'b1', label: 'B1', className: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' },
  { level: 'b2', label: 'B2', className: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300' },
] as const;

export function AdvancedLevelTag({ unit, size = 'sm' }: { unit: Unit; size?: 'sm' | 'md' }) {
  const level = displayedLevel(unit);
  const tag = ADVANCED_TAGS.find(t => level === t.level);
  if (!tag) return null;
  const text = size === 'sm' ? 'text-[0.68rem]' : 'text-xs';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold ${text} ${tag.className}`}>
      {tag.label}
    </span>
  );
}
