import { z } from 'zod';

const email = z.string().trim().toLowerCase().email();
const password = z.string().min(8, 'Password must be at least 8 characters');
const name = z.string().trim().min(1).max(120);

const username = z.string().trim().toLowerCase().regex(
  /^[a-z0-9][a-z0-9._-]{2,31}$/,
  'Use 3–32 letters, numbers, dots, hyphens or underscores',
);
const registration = z.object({ name, email: email.optional(), username: username.optional(), password });
const hasLogin = (data: { username?: string; email?: string }) => !!(data.username || data.email);
const loginFields = {
  identifier: z.string().trim().toLowerCase().min(1).max(254).optional(),
  email: email.optional(),
};
function normalizeLogin<T extends { identifier?: string; email?: string }>(data: T) {
  return { ...data, identifier: data.identifier ?? data.email! };
}

export const teacherRegisterSchema = registration.extend({ signupCode: z.string().optional() })
  .refine(hasLogin, { message: 'Choose a username', path: ['username'] });
export const studentRegisterSchema = registration.refine(hasLogin, { message: 'Choose a username', path: ['username'] });
export const loginSchema = z.object({ ...loginFields, password: z.string().min(1) })
  .refine(data => data.identifier || data.email, { message: 'Enter your username or email' }).transform(normalizeLogin);
export const temporaryPasswordSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(1).max(254),
  currentPassword: z.string().min(1),
  newPassword: password,
});
export const studentLevelSchema = z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
export type StudentLevel = z.infer<typeof studentLevelSchema>;
export const batchRegisterStudentsSchema = z.object({
  students: z.array(z.object({ name, level: studentLevelSchema })).min(1).max(50),
  temporaryPassword: z.boolean().default(true),
});

export const createClassSchema = z.object({
  name: z.string().trim().min(1).max(120),
});

export const updateClassSchema = z.object({
  workspace: z.object({
    cover: z.number().int().min(0).max(3),
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
    materials: z.array(z.object({title:z.string().trim().min(1).max(120),url:z.string().url().regex(/^https:\/\//i).max(2000), pinned:z.boolean()})).max(100)
  }).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  archived: z.boolean().optional(),
});

const exerciseSchema = z.object({
  type: z.enum(['multiple-choice', 'fill-blank', 'translation']),
  prompt: z.string().min(1),
  answer: z.string().min(1),
  options: z.array(z.string()).optional(),
  hint: z.string().optional(),
});

const vocabItemSchema = z.object({
  french: z.string().min(1),
  english: z.string().min(1),
  pronunciation: z.string().min(1),
  example: z.string().optional(),
  exampleTranslation: z.string().optional(),
  funnyNote: z.string().optional(),
});

const lessonBodySchema = z.object({
  kind: z.literal('lesson'),
  vocab: z.array(vocabItemSchema).default([]),
  exercises: z.array(exerciseSchema).min(1),
  xpReward: z.number().int().nonnegative().default(10),
});

const quizBodySchema = z.object({
  kind: z.literal('quiz'),
  items: z.array(exerciseSchema).min(1),
  xpReward: z.number().int().nonnegative().default(10),
});

// Page bodies are markdown text; the array is a validation-time payload
// only — createContent/updateContent strip it out to files on disk and
// never persist it into body_json (see server/src/lib/contentFiles.ts).
const readingQuestionSchema = exerciseSchema.extend({
  // The page the answer can be found on, shown to the student with the question.
  page: z.number().int().min(1).max(5000).optional(),
});

const readingDocumentSchema = z.object({
  textbookId: z.string().uuid(),
  startPage: z.number().int().min(1).max(5000).optional(),
  endPage: z.number().int().min(1).max(5000).optional(),
}).refine(d => !d.startPage || !d.endPage || d.endPage >= d.startPage, {
  message: 'End page must be at or after start page',
});

const readingBodySchema = z.object({
  kind: z.literal('reading'),
  pages: z.array(z.string().trim().min(1).max(20_000)).max(50).default([]),
  document: readingDocumentSchema.optional(),
  // Comprehension questions answered after the last page. Copies, not links
  // to the question bank, and graded like a quiz.
  questions: z.array(readingQuestionSchema).max(40).default([]),
  xpReward: z.number().int().nonnegative().default(10),
  // Whether finishing this counts toward XP/grades, or is just tracked as
  // read. A teacher chooses this per lesson.
  gradable: z.boolean().default(true),
});

const delfLevel = z.enum(['a1', 'a2', 'b1', 'b2']);

const listeningQuestionSchema = z
  .object({
    type: z.enum(['multiple-choice', 'short']),
    prompt: z.string().trim().min(1).max(500),
    options: z.array(z.string().trim().min(1).max(300)).min(2).max(6).optional(),
    answer: z.string().trim().min(1).max(300),
    explanation: z.string().trim().max(1000).optional(),
  })
  .refine((q) => q.type !== 'multiple-choice' || (q.options?.includes(q.answer) ?? false), {
    message: 'A multiple-choice answer must be one of its options',
  });

const listeningBodySchema = z.object({
  kind: z.literal('listening'),
  level: delfLevel.optional(),
  situation: z.string().trim().max(500).default(''),
  // How many times the recording can be played; the DELF plays most documents twice.
  plays: z.number().int().min(1).max(3).default(2),
  script: z
    .array(z.object({ speaker: z.string().trim().max(60).optional(), text: z.string().trim().min(1).max(3000) }))
    .max(60),
  audio: z.object({ name: z.string().trim().min(1).max(255), allowSeeking: z.boolean().default(false) }).optional(),
  questions: z.array(listeningQuestionSchema).min(1).max(40),
  xpReward: z.number().int().nonnegative().default(10),
});

// Free writing marked by the teacher against the DELF grid for `level`.
const writingBodySchema = z.object({
  kind: z.literal('writing'),
  level: delfLevel,
  consigne: z.string().trim().min(1).max(3000),
  minWords: z.number().int().min(1).max(2000),
  timeMinutes: z.number().int().min(1).max(240).optional(),
  checklist: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
  // Shown to a student only after they have submitted.
  modelAnswer: z.string().trim().max(20_000).optional(),
  xpReward: z.number().int().nonnegative().default(10),
});

export const contentBodySchema = z
  .discriminatedUnion('kind', [lessonBodySchema, quizBodySchema, readingBodySchema, listeningBodySchema, writingBodySchema])
  .superRefine((body, ctx) => {
    if (body.kind === 'listening' && !body.audio && !body.script.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['script'], message: 'Add a script or upload an audio file' });
    }
    if (body.kind !== 'reading') return;
    if (body.pages.length === 0 && !body.document) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['pages'],
        message: 'Add at least one page or attach a class PDF or EPUB',
      });
      return;
    }
    if (!body.document) {
      body.questions.forEach((q, i) => {
        if (q.page !== undefined && q.page > body.pages.length) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['questions', i, 'page'],
            message: `Question ${i + 1} points at page ${q.page}, but the article has ${body.pages.length}`,
          });
        }
      });
    }
  });
export type ContentBody = z.infer<typeof contentBodySchema>;

export const createContentSchema = z.object({
  title: z.string().trim().min(1).max(200),
  subtitle: z.string().trim().max(300).optional().default(''),
  body: contentBodySchema,
});

export const updateContentSchema = createContentSchema.partial();

const maxAttempts = z.number().int().min(1).max(20).nullable();

export const createAssignmentSchema = z.object({
  contentId: z.string().min(1),
  dueAt: z.string().datetime().nullable().optional(),
  maxAttempts: maxAttempts.optional(),
  acceptLate: z.boolean().optional(),
});

export const bulkAssignSchema = createAssignmentSchema.extend({
  classIds: z.array(z.string().min(1)).min(1).max(50),
});

export const updateAssignmentSchema = z.object({
  module: z.string().trim().max(120).optional(),
  releaseAt: z.string().datetime().nullable().optional(),
  dueAt: z.string().datetime().nullable().optional(),
  visible: z.boolean().optional(),
  maxAttempts: maxAttempts.optional(),
  acceptLate: z.boolean().optional(),
});

export const assignmentOverrideSchema = z.object({
  dueAt: z.string().datetime().nullable(),
});

export const duplicateClassSchema = z.object({
  name: z.string().trim().min(1).max(120),
  copyAssignments: z.boolean().default(true),
  copyAnnouncements: z.boolean().default(false),
});

export const duplicateContentSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
});

const bankTag = z.string().trim().toLowerCase().min(1).max(40);

export const bankQuestionSchema = exerciseSchema
  .extend({
    prompt: z.string().trim().min(1).max(1000),
    answer: z.string().trim().min(1).max(500),
    hint: z.string().trim().max(500).optional(),
    options: z.array(z.string().trim().min(1).max(300)).min(2).max(8).optional(),
    tags: z.array(bankTag).max(10).default([]).transform((tags) => [...new Set(tags)]),
    readingId: z.string().min(1).nullable().optional(),
    page: z.number().int().min(1).max(50).nullable().optional(),
  })
  .refine((q) => q.type !== 'multiple-choice' || (q.options?.includes(q.answer) ?? false), {
    message: 'A multiple-choice answer must be one of its options',
  });

export const importBankSchema = z.object({
  questions: z.array(bankQuestionSchema).min(1).max(200),
});

export const deleteBankSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500),
});

export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().max(5000).default(''),
  pinned: z.boolean().default(false),
});

export const updateAnnouncementSchema = z.object({
  pinned: z.boolean().optional(),
});

export const enrollSchema = z.object({
  joinCode: z.string().trim().min(1),
});

// Only the answers themselves are accepted from the client. Correctness,
// score and XP are all worked out server-side in lib/grading.ts, so anything
// else an older client still sends (correct, score, xpEarned) is stripped.
export const submitAttemptSchema = z.object({
  responses: z
    .array(
      z.object({
        index: z.number().int().nonnegative(),
        answerGiven: z.string().max(2000).optional(),
      })
    )
    .max(500),
  // Writing assignments only: the student's full text.
  text: z.string().max(20_000).optional(),
});

const band = z.number().int().min(0).max(3);

export const reviewAttemptSchema = z.object({
  bands: z.object({ task: band, coherence: band, sociolinguistic: band, lexicon: band, morphosyntax: band }),
  feedback: z.string().trim().max(5000).optional().default(''),
});

export const resetWithRecoveryCodeSchema = z.object({
  ...loginFields,
  recoveryCode: z.string().trim().min(1),
  newPassword: password,
}).refine(data => data.identifier || data.email, { message: 'Enter your username or email' }).transform(normalizeLogin);

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: password,
});

export const regenerateRecoveryCodeSchema = z.object({
  currentPassword: z.string().min(1),
});

export const resetStudentPasswordSchema = z.object({
  newPassword: password,
  temporaryPassword: z.boolean().default(false),
});

export const createFlagSchema = z.object({
  questionIndex: z.number().int().nonnegative(),
  reason: z.string().trim().max(500).optional().default(''),
});

export const addCoTeacherSchema = z.object(loginFields)
  .refine(data => data.identifier || data.email, { message: 'Enter a username or email' }).transform(normalizeLogin);

export const joinClassAsTeacherSchema = z.object({
  inviteCode: z.string().trim().min(1),
});

export const printAccountsSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(50).optional() });
export const setupCodeSchema = z.object({ code: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
export const redeemSetupSchema = setupCodeSchema.extend({ newPassword: password });
