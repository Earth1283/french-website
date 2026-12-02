import { checkAnswer } from '../shared/fuzzy.js';
import type { ContentBody } from './validation.js';

export function isTypedAnswerAccepted(input: string, expected: string): boolean {
  return checkAnswer(input, expected) !== 'wrong';
}

interface GradableExercise {
  type: 'multiple-choice' | 'fill-blank' | 'translation';
  answer: string;
}

export function isAnswerCorrect(exercise: GradableExercise, answerGiven: string): boolean {
  if (exercise.type === 'multiple-choice') return answerGiven === exercise.answer;
  return isTypedAnswerAccepted(answerGiven.trim(), exercise.answer);
}

/** Listening questions: MCQs match exactly, short written answers get the typed-answer tolerance. */
export function isListeningAnswerCorrect(question: { type: 'multiple-choice' | 'short'; answer: string }, answerGiven: string): boolean {
  if (question.type === 'multiple-choice') return answerGiven === question.answer;
  return isTypedAnswerAccepted(answerGiven.trim(), question.answer);
}

export interface SubmittedResponse {
  index: number;
  answerGiven?: string;
}

export interface GradedResponse {
  index: number;
  correct: boolean;
  answerGiven: string;
}

export type GradeResult =
  | { ok: true; score: number | null; xpEarned: number; responses: GradedResponse[]; submissionText?: string }
  | { ok: false; error: string };

export function gradeAttempt(body: ContentBody, submitted: SubmittedResponse[], text?: string): GradeResult {
  // A reading with no questions is credited for being read. With questions,
  // they are marked like a quiz; a non-gradable one still records the
  // answers but earns no score or XP.
  if (body.kind === 'reading' && body.questions.length === 0) {
    return {
      ok: true,
      score: body.gradable ? 100 : null,
      xpEarned: body.gradable ? body.xpReward : 0,
      responses: [],
    };
  }

  // Writing is marked by the teacher later: the score stays null until then,
  // and XP is earned for handing the work in.
  if (body.kind === 'writing') {
    const trimmed = text?.trim() ?? '';
    if (!trimmed) return { ok: false, error: 'Write your text before submitting' };
    return { ok: true, score: null, xpEarned: body.xpReward, responses: [], submissionText: trimmed };
  }

  const checkers: ((answer: string) => boolean)[] =
    body.kind === 'listening'
      ? body.questions.map((q) => (a: string) => isListeningAnswerCorrect(q, a))
      : (body.kind === 'lesson' ? body.exercises : body.kind === 'reading' ? body.questions : body.items).map(
          (ex) => (a: string) => isAnswerCorrect(ex, a)
        );
  if (submitted.length !== checkers.length) {
    return { ok: false, error: `Expected an answer for each of the ${checkers.length} questions` };
  }

  const graded = new Map<number, GradedResponse>();
  for (const { index, answerGiven } of submitted) {
    const check = checkers[index];
    if (!check || graded.has(index)) {
      return { ok: false, error: 'Answers must be for distinct questions in this assignment' };
    }
    if (answerGiven === undefined) {
      return { ok: false, error: 'Answers are missing. Your app may be out of date; refresh the page and try again' };
    }
    graded.set(index, { index, correct: check(answerGiven), answerGiven });
  }

  const responses = [...graded.values()].sort((a, b) => a.index - b.index);
  const correctCount = responses.filter((r) => r.correct).length;
  const counts = body.kind !== 'reading' || body.gradable;
  return {
    ok: true,
    score: counts ? Math.round((correctCount / checkers.length) * 100) : null,
    xpEarned: counts ? body.xpReward : 0,
    responses,
  };
}
