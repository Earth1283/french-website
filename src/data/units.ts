import type { Lesson, Unit } from '../types';
import { UNIT_CATALOG } from './unitCatalog';

const lessonModules = import.meta.glob<Record<string, Lesson[]>>('./lessons/*.ts', { eager: true });
const lessonsById = new Map(
  Object.values(lessonModules).flatMap(module => Object.values(module).flat().map(lesson => [lesson.id, lesson] as const)),
);

export const UNITS: Unit[] = UNIT_CATALOG.map(({ lessonIds, ...unit }) => ({
  ...unit,
  lessons: lessonIds.map(id => {
    const lesson = lessonsById.get(id);
    if (!lesson) throw new Error(`Missing curriculum lesson "${id}"`);
    return lesson;
  }),
}));

export function getTotalLessons(): number {
  return UNITS.reduce((sum, u) => sum + u.lessons.length, 0);
}

export function getAllVocab() {
  return UNITS.flatMap(u =>
    u.lessons.flatMap(l =>
      l.vocab.map(v => ({ ...v, unitId: u.id, unitTitle: u.title, lessonId: l.id }))
    )
  );
}
