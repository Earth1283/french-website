import { CEFR_LEVELS } from '../types';
import { z } from 'zod';
import type { Mistake } from '../types/notebook';
import { RUBRIC_CRITERION_IDS, type RubricBand } from '../../server/src/shared/writingRubric';
import { useNotebookStore } from '../stores/notebookStore';
import { isMistake } from '../utils/notebook';
import { useProgressStore } from '../stores/progressStore';
import { useTestStore } from '../stores/testStore';
import { useLearnerStore } from '../stores/learnerStore';
import { useExamStore } from '../stores/examStore';
import { useConversationStore } from '../stores/conversationStore';

const count = z.number().int().nonnegative();
const finite = z.number().finite();
const strings = z.array(z.string());
const correction = z.object({ original: z.string(), corrected: z.string(), explanation: z.string() });
const level = z.enum(['a1', 'a2', 'b1', 'b2']);
const testResponse = z.object({
  itemId: z.string(), topic: z.string(), correct: z.boolean(), thetaAtTime: finite,
  a: finite, b: finite, c: finite.optional(),
});
const testResult = z.object({
  id: z.string(), date: z.string(), theta: finite, se: finite, cefrLevel: z.string(),
  cefrBand: z.enum(['lower', 'mid', 'upper']).nullable(), itemsAdministered: count, correctCount: count,
  topicBreakdown: z.record(z.object({ correct: count, total: count })), responses: z.array(testResponse),
});
const comprehensionResult = z.object({
  id: z.string(), docId: z.string(), date: z.string(), mode: z.enum(['exam', 'practice']),
  correct: count, total: count.positive(),
});
const scoreFitsTotal = (result: { correct: number; total: number }) => result.correct <= result.total;
const assessment = z.object({
  score: finite, maxScore: finite, summary: z.string().optional(),
  corrections: z.array(correction).optional(), tooShort: z.boolean().optional(),
});
const band = count.max(3).transform(value => value as RubricBand);
const writingCriterion = z.enum(RUBRIC_CRITERION_IDS);
const speakingCriterion = z.enum(['task', 'interaction', 'lexicon', 'morphosyntax', 'phonology']);
const writingEvaluation = assessment.extend({
  source: z.enum(['ai', 'self', 'teacher']),
  bands: z.object({ task: band, coherence: band, sociolinguistic: band, lexicon: band, morphosyntax: band }),
  comments: z.record(writingCriterion, z.string()),
});
const speakingEvaluation = assessment.extend({
  source: z.enum(['ai', 'self']),
  bands: z.object({ task: band, interaction: band, lexicon: band, morphosyntax: band, phonology: band }),
  comments: z.record(speakingCriterion, z.string()), transcripts: strings.optional(),
});
const mockScore = z.object({ score: finite.min(0).max(25), source: z.enum(['auto', 'ai', 'self']) });
const examPrep = z.object({
  level: level.nullable().optional(),
  readingResults: z.array(comprehensionResult.extend({
    answers: z.array(z.string().nullable()).transform(answers => answers.map(answer => answer ?? undefined)),
  }).refine(scoreFitsTotal)).optional(),
  listeningResults: z.array(comprehensionResult.refine(scoreFitsTotal)).optional(),
  writingSubmissions: z.array(z.object({
    id: z.string(), taskId: z.string(), date: z.string(), text: z.string(),
    wordCount: count, secondsSpent: finite.nonnegative(), evaluation: writingEvaluation.nullable(),
  })).optional(),
  speakingAttempts: z.array(z.object({
    id: z.string(), taskId: z.string(), date: z.string(), secondsPerPart: z.array(finite.nonnegative()),
    evaluation: speakingEvaluation.nullable(),
  })).optional(),
  mockResults: z.array(z.object({
    id: z.string(), level, date: z.string(), listening: mockScore, writing: mockScore, speaking: mockScore,
    reading: finite.min(0).max(25).nullable().default(null), readingDocIds: strings.optional(),
    listeningDocIds: strings, writingTaskIds: strings, speakingTaskId: z.string(),
  })).optional(),
});

const BACKUP_VERSION = 5;
const backupSchema = z.object({
  version: count.min(1).max(BACKUP_VERSION).optional(),
  exportedAt: z.string().datetime().optional(),
  completedLessons: strings,
  xp: count.optional(),
  streak: count.optional(),
  daysPracticed: count.optional(),
  lastStudiedDate: z.string().optional(),
  earnedBadges: strings.optional(),
  bookmarkedLessons: strings.optional(),
  srsData: z.record(z.object({
    interval: finite.nonnegative(), ease: finite.positive(), nextReview: z.string(), reps: count,
    lapses: count.optional(), introduced: z.string().optional(),
  })).optional(),
  unit12Mode: z.enum(['full-freedom', 'earned-reward']).nullable().optional(),
  accentColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  testHistory: z.array(testResult).optional(),
  learnerProfile: z.object({
    goals: z.array(z.enum(['trip', 'moving', 'exam', 'fun'])), targetDate: z.string().nullable(),
    priorLevel: z.enum(['none', 'some', 'placed']),
    currentCefr: z.enum(CEFR_LEVELS).optional(),
    targetCefr: z.enum(CEFR_LEVELS).optional(),
  }).nullable().optional(),
  exerciseStats: z.record(z.object({ attempts: count, correct: count, lastCorrect: z.boolean() })).optional(),
  notebook: z.object({
    mistakes: z.array(z.custom<Mistake>(isMistake)), historyImported: z.boolean(),
  }).optional(),
  examPrep: examPrep.optional(),
  conversationHistory: z.array(z.object({
    id: z.string(), scenarioId: z.string(), date: z.string(), missionComplete: z.boolean(), exchanges: count,
    debrief: z.object({
      source: z.enum(['ai', 'scripted']), summary: z.string(), strengths: strings,
      corrections: z.array(correction), phrases: z.array(z.object({ french: z.string(), english: z.string() })),
    }),
  })).optional(),
}).refine(data => data.version !== undefined || (
  data.exportedAt !== undefined && data.xp !== undefined && data.streak !== undefined
), { message: 'Unrecognized legacy backup' });

export function exportProgress() {
  const progressState = useProgressStore.getState();
  const testState = useTestStore.getState();
  const learnerState = useLearnerStore.getState();
  const examState = useExamStore.getState();

  const data = {
    version: BACKUP_VERSION,
    notebook: { mistakes: useNotebookStore.getState().mistakes, historyImported: useNotebookStore.getState().historyImported },
    completedLessons: progressState.completedLessons,
    xp: progressState.xp,
    streak: progressState.streak,
    daysPracticed: progressState.daysPracticed,
    lastStudiedDate: progressState.lastStudiedDate,
    earnedBadges: progressState.earnedBadges,
    bookmarkedLessons: progressState.bookmarkedLessons,
    srsData: progressState.srsData,
    unit12Mode: progressState.unit12Mode,
    accentColor: progressState.accentColor,
    testHistory: testState.history,
    learnerProfile: learnerState.profile,
    exerciseStats: learnerState.exerciseStats,
    examPrep: {
      level: examState.level,
      listeningResults: examState.listeningResults,
      readingResults: examState.readingResults,
      writingSubmissions: examState.writingSubmissions,
      speakingAttempts: examState.speakingAttempts,
      mockResults: examState.mockResults,
    },
    conversationHistory: useConversationStore.getState().history,
    exportedAt: new Date().toISOString(),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'bonjour-survival-progress.json';
  a.click();
  URL.revokeObjectURL(url);
}

export async function importProgress(file: File): Promise<'ok' | 'error'> {
  const undo: (() => void)[] = [];
  try {
    const data = backupSchema.parse(JSON.parse(await file.text()));

    function restore<State extends object>(
      store: { getState: () => State; setState: (state: Partial<State>) => void },
      patch: Partial<State>,
    ) {
      const previous = store.getState();
      undo.push(() => store.setState(previous));
      store.setState(patch);
    }

    const {
      version, exportedAt, notebook, testHistory, learnerProfile, exerciseStats, examPrep, conversationHistory,
      ...progress
    } = data;
    if (progress.daysPracticed === undefined && progress.streak !== undefined) {
      progress.daysPracticed = progress.streak;
    }
    restore(useProgressStore, progress);
    if (testHistory) restore(useTestStore, { history: testHistory });
    if (learnerProfile !== undefined || exerciseStats !== undefined) {
      restore(useLearnerStore, {
        ...(learnerProfile !== undefined && { profile: learnerProfile }),
        ...(exerciseStats !== undefined && { exerciseStats }),
      });
    }
    if (notebook) restore(useNotebookStore, notebook);
    if (examPrep) restore(useExamStore, examPrep);
    if (conversationHistory) restore(useConversationStore, { history: conversationHistory });
    return 'ok';
  } catch {
    for (const restore of undo.reverse()) {
      try {
        restore();
      } catch {
        // Zustand updates memory before persisting. Restore the other stores even if storage is unavailable.
      }
    }
    return 'error';
  }
}
