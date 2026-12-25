import { textbooks } from './textbooks.js';
import {db} from '../db/connection.js';
import {listClassTeachers} from '../db/queries/classes.js';
import { Router } from 'express';
import { requireStudent } from '../auth/middleware.js';
import {
  enrollStudent,
  getClassByJoinCode,
  isEnrolled,
  listClassesForStudent,
  unenrollStudent,
} from '../db/queries/classes.js';
import { listAnnouncementsByClass } from '../db/queries/announcements.js';
import { getAssignmentById, getOverride, listAssignmentsForStudent } from '../db/queries/assignments.js';
import type { AssignmentRow } from '../db/queries/assignments.js';
import { getContentAudio, getContentById, hydrateContentBody } from '../db/queries/content.js';
import { getAttemptForStudentAssignment, listAttemptsForStudent, recordAttempt } from '../db/queries/attempts.js';
import { createFlag } from '../db/queries/flags.js';
import { enrollLimiter } from './rateLimits.js';
import { sendListeningAudio } from '../lib/listeningAudio.js';
import { gradeAttempt } from '../lib/grading.js';
import { closedMessage, evaluateAttemptPolicy } from '../lib/attemptPolicy.js';
import { createFlagSchema, enrollSchema, submitAttemptSchema } from '../lib/validation.js';

export const studentRouter = Router();
studentRouter.use(requireStudent);
studentRouter.use('/textbooks', textbooks('student'));

function policyFor(studentId: string, assignment: AssignmentRow, attemptsUsed: number) {
  const override = getOverride(assignment.id, studentId);
  return evaluateAttemptPolicy({
    dueAt: assignment.due_at,
    acceptLate: !!assignment.accept_late,
    maxAttempts: assignment.max_attempts,
    override: override ? { dueAt: override.due_at, extraAttempts: override.extra_attempts } : null,
    attemptsUsed,
  });
}

studentRouter.post('/enroll', enrollLimiter, (req, res) => {
  const parsed = enrollSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const cls = getClassByJoinCode(parsed.data.joinCode.toUpperCase());
  if (!cls || cls.archived_at) {
    res.status(404).json({ error: 'No class found with that join code' });
    return;
  }
  enrollStudent(req.studentId!, cls.id);
  res.status(201).json({ class: cls });
});

studentRouter.get('/classes', (req, res) => {
  res.json({ classes: listClassesForStudent(req.studentId!) });
});

studentRouter.delete('/classes/:classId', (req, res) => {
  if (!isEnrolled(req.studentId!, req.params.classId)) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  unenrollStudent(req.studentId!, req.params.classId);
  res.status(204).end();
});

studentRouter.get('/classes/:classId/announcements', (req, res) => {
  if (!isEnrolled(req.studentId!, req.params.classId)) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  res.json({ announcements: listAnnouncementsByClass(req.params.classId) });
});

studentRouter.get('/classes/:classId/assignments', (req, res) => {
  if (!isEnrolled(req.studentId!, req.params.classId)) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  const assignments = listAssignmentsForStudent(req.studentId!, req.params.classId).map((a) => {
    const policy = evaluateAttemptPolicy({
      dueAt: a.due_at,
      acceptLate: !!a.accept_late,
      maxAttempts: a.max_attempts,
      override: { dueAt: a.override_due_at, extraAttempts: a.override_extra_attempts },
      attemptsUsed: a.attempt_count,
    });
    return { ...a, due_at: policy.effectiveDueAt, attemptsLeft: policy.attemptsLeft, closed: policy.closed };
  });
  res.json({ assignments });
});

function visibleAssignment(studentId: string, id: string) {
  const assignment = getAssignmentById(id);
  if (!assignment?.visible || (assignment.release_at && Date.parse(assignment.release_at) > Date.now()) ||
    !isEnrolled(studentId, assignment.class_id)) return;
  return assignment;
}

studentRouter.get('/assignments/:assignmentId/audio', (req, res) => {
  const assignment = visibleAssignment(req.studentId!, req.params.assignmentId);
  sendListeningAudio(req, res, assignment ? getContentAudio(assignment.content_id) : undefined);
});

studentRouter.get('/assignments/:assignmentId', (req, res) => {
  const assignment = visibleAssignment(req.studentId!, req.params.assignmentId);
  if (!assignment) {
    res.status(404).json({ error: 'Assignment not found' });
    return;
  }
  const content = getContentById(assignment.content_id);
  if (!content) {
    res.status(404).json({ error: 'Assignment content not found' });
    return;
  }
  const previousAttempt = getAttemptForStudentAssignment(req.studentId!, assignment.id);
  const submitted = !!previousAttempt?.completed_at;
  let body = hydrateContentBody(content);
  // A writing task's model answer is only revealed once the student has
  // handed in their own text.
  if (body.kind === 'writing' && !submitted) {
    const { modelAnswer: _hidden, ...rest } = body;
    body = rest;
  }
  const policy = policyFor(req.studentId!, assignment, previousAttempt?.attempt_count ?? 0);
  res.json({
    assignment: { ...assignment, due_at: policy.effectiveDueAt },
    policy,
    content: {
      id: content.id,
      title: content.title,
      subtitle: content.subtitle,
      kind: content.kind,
      body,
    },
    previousAttempt: submitted
      ? {
          score: previousAttempt!.score,
          xpEarned: previousAttempt!.xp_earned,
          ...(body.kind === 'writing'
            ? {
                submissionText: previousAttempt!.submission_text,
                review: previousAttempt!.review_json ? JSON.parse(previousAttempt!.review_json) : null,
                reviewedAt: previousAttempt!.reviewed_at,
              }
            : {}),
        }
      : null,
  });
});

studentRouter.post('/assignments/:assignmentId/attempts', (req, res) => {
  const assignment = visibleAssignment(req.studentId!, req.params.assignmentId);
  if (!assignment) {
    res.status(404).json({ error: 'Assignment not found' });
    return;
  }
  const parsed = submitAttemptSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const policy = policyFor(
    req.studentId!,
    assignment,
    getAttemptForStudentAssignment(req.studentId!, assignment.id)?.attempt_count ?? 0
  );
  if (policy.closed) {
    res.status(403).json({ error: closedMessage(policy), closed: policy.closed });
    return;
  }
  const content = getContentById(assignment.content_id);
  if (!content) {
    res.status(404).json({ error: 'Assignment content not found' });
    return;
  }
  const graded = gradeAttempt(hydrateContentBody(content), parsed.data.responses, parsed.data.text);
  if (!graded.ok) {
    res.status(400).json({ error: graded.error });
    return;
  }
  const attempt = recordAttempt(
    req.studentId!,
    assignment.id,
    graded.responses,
    graded.score,
    graded.xpEarned,
    graded.submissionText ?? null
  );
  res.status(201).json({ attempt });
});

studentRouter.post('/assignments/:assignmentId/flags', (req, res) => {
  const assignment = visibleAssignment(req.studentId!, req.params.assignmentId);
  if (!assignment) {
    res.status(404).json({ error: 'Assignment not found' });
    return;
  }
  const parsed = createFlagSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const flag = createFlag(req.studentId!, assignment.id, parsed.data.questionIndex, parsed.data.reason);
  res.status(201).json({ flag });
});

studentRouter.get('/progress', (req, res) => {
  const attempts = listAttemptsForStudent(req.studentId!);
  const completed = attempts.filter((a) => a.completed_at);
  const totalXp = completed.reduce((sum, a) => sum + (a.xp_earned ?? 0), 0);
  // Ungraded work (supplementary reading, writing awaiting review) has no
  // score and must not drag the average down as if it were a zero.
  const scored = completed.filter((a) => a.score !== null);
  const averageScore = scored.length
    ? scored.reduce((sum, a) => sum + (a.score ?? 0), 0) / scored.length
    : 0;
  res.json({ totalXp, averageScore, completedCount: completed.length, attempts });
});

studentRouter.get('/classes/:classId/people', (req, res) => {
  if (!isEnrolled(req.studentId!, req.params.classId)) {
    res.sendStatus(404);
    return;
  }
  res.json({ people: listClassTeachers(req.params.classId).map(({ name, role }) => ({ name, role })) });
});
studentRouter.route('/assignments/:id/notes').all((req, res) => {
  const a = getAssignmentById(req.params.id);
  if (
    !a?.visible ||
    (a.release_at && Date.parse(a.release_at) > Date.now()) ||
    !isEnrolled(req.studentId!, a.class_id)
  ) {
    res.sendStatus(404);
    return;
  }
  if (req.method === 'POST') {
    const message = req.body?.message;
    if (typeof message !== 'string' || !message.trim() || message.length > 2000) {
      res.sendStatus(400);
      return;
    }
    db.prepare(
      "INSERT INTO assignment_notes(assignment_id,student_id,author,message) VALUES(?,?,'Student',?)",
    ).run(a.id, req.studentId, message.trim());
  }
  res.json({
    notes: db
      .prepare(
        'SELECT author,message,created_at FROM assignment_notes WHERE assignment_id=? AND student_id=? ORDER BY id',
      )
      .all(a.id, req.studentId),
  });
});
