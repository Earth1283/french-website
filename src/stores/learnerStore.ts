import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ExerciseStat, LearnerProfile } from '../types';
import { lessonItemKey } from '../utils/srs';

interface LearnerStore {
  profile: LearnerProfile | null;
  personalizePromptDismissed: boolean;
  exerciseStats: Record<string, ExerciseStat>;
  setProfile: (profile: LearnerProfile) => void;
  clearProfile: () => void;
  dismissPersonalizePrompt: () => void;
  recordExercise: (lessonId: string, exerciseId: string, correct: boolean) => void;
  resetExerciseStats: () => void;
}

export const useLearnerStore = create<LearnerStore>()(
  persist(
    (set) => ({
      profile: null,
      personalizePromptDismissed: false,
      exerciseStats: {},

      setProfile: (profile) => set({ profile }),

      clearProfile: () => set({ profile: null }),

      dismissPersonalizePrompt: () => set({ personalizePromptDismissed: true }),

      recordExercise: (lessonId, exerciseId, correct) => set(s => {
        const key = lessonItemKey(lessonId, exerciseId);
        const prev = s.exerciseStats[key] ?? { attempts: 0, correct: 0, lastCorrect: false };
        return {
          exerciseStats: {
            ...s.exerciseStats,
            [key]: {
              attempts: prev.attempts + 1,
              correct: prev.correct + (correct ? 1 : 0),
              lastCorrect: correct,
            },
          },
        };
      }),

      resetExerciseStats: () => set({ exerciseStats: {} }),
    }),
    { name: 'french-learner' }
  )
);
