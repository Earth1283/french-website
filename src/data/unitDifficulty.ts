import type { CEFRBand, ExerciseType, Unit } from '../types';

const LEVELS = {
  'pre-a1': { cefr: 'pre-a1', difficulty: -2.2 },
  a1: { cefr: 'a1', difficulty: -0.6 },
  'a1-a2': { cefr: 'a2', difficulty: 0.4 },
  a2: { cefr: 'a2', difficulty: 1.3 },
  'a2-b1': { cefr: 'b1', difficulty: 0.9 },
  b1: { cefr: 'b1', difficulty: 1.6 },
  b2: { cefr: 'b2', difficulty: 2.4 },
} satisfies Record<Unit['level'], { cefr: CEFRBand; difficulty: number }>;

export function getUnitCEFR(unit: Pick<Unit, 'level'>): CEFRBand {
  return LEVELS[unit.level].cefr;
}

export function estimateSeedDifficulty(unit: Unit, lessonIndexInUnit: number, totalLessonsInUnit: number, type: ExerciseType): number {
  const positionBump = 0.15 * (lessonIndexInUnit / totalLessonsInUnit);
  const typeBump = type === 'translation' ? 0.3 : type === 'fill-blank' ? 0.1 : 0;
  return LEVELS[unit.level].difficulty + positionBump + typeBump;
}
