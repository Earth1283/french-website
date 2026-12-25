import { printAccounts } from '../db/queries/studentSetup.js';
import { printAccountsSchema } from '../lib/validation.js';
import { canTeacherUseTextbook, textbooks } from './textbooks.js';
import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { Router } from 'express';
import { requireTeacher } from '../auth/middleware.js';
import {
  addCoTeacher,
  createClass,
  enrollStudent,
  getClassById,
  getClassByTeacherInviteCode,
  getGradebookCells,
  getRoster,
  getTeacherClassRole,
  isEnrolled,
  listClassTeachers,
  listClassesByTeacher,
  removeCoTeacher,
  revokeTeacherInviteCode,
  rotateJoinCode,
  rotateTeacherInviteCode,
  unenrollStudent,
  updateClass,
  type ClassRole,
  type ClassRow,
} from '../db/queries/classes.js';
import {
  createAnnouncement,
  deleteAnnouncement,
  getAnnouncementById,
  listAnnouncementsByClass,
  updateAnnouncement,
} from '../db/queries/announcements.js';
import {
  canTeacherAccessContent,
  createContent,
  deleteContent,
  getContentById,
  getContentAudio,
  hydrateContentBody,
  listContentByTeacher,
  updateContent,
} from '../db/queries/content.js';
import {
  createAssignment,
  deleteAssignment,
  deleteOverride,
  getAssignmentById,
  getOverride,
  isContentAssignedToClass,
  listAssignmentsByClass,
  updateAssignment,
  upsertOverride,
} from '../db/queries/assignments.js';
import {
  createBankQuestion,
  deleteBankQuestions,
  getBankQuestion,
  importBankQuestions,
  listBankQuestions,
  updateBankQuestion,
} from '../db/queries/bank.js';
import { getClassActivity } from '../db/queries/classActivity.js';
import { db } from '../db/connection.js';
import { parseContentUpload, readContentUpload, sendListeningAudio } from '../lib/listeningAudio.js';
import { buildStudentReports } from '../lib/classInsights.js';
import {
  getAttemptById,
  getQuestionStatsForAssignment,
  listSubmissionsForAssignment,
  reviewAttempt,
} from '../db/queries/attempts.js';
import { countUnresolvedFlagsByAssignment, getFlagById, listFlagsForAssignment, resolveFlag } from '../db/queries/flags.js';
import { createStudent, getStudentByLogin, updateStudentPassword } from '../db/queries/students.js';
import { getTeacherByLogin } from '../db/queries/teachers.js';
import { hashPassword } from '../auth/hash.js';
import { bandsToPercent, countWords } from '../lib/rubric.js';
import {
  addCoTeacherSchema,
  assignmentOverrideSchema,
  bankQuestionSchema,
  bulkAssignSchema,
  createAnnouncementSchema,
  createAssignmentSchema,
  createClassSchema,
  createContentSchema,
  deleteBankSchema,
  batchRegisterStudentsSchema,
  duplicateClassSchema,
  duplicateContentSchema,
  importBankSchema,
  joinClassAsTeacherSchema,
  resetStudentPasswordSchema,
  reviewAttemptSchema,
  updateAnnouncementSchema,
  updateAssignmentSchema,
  updateClassSchema,
  updateContentSchema,
} from '../lib/validation.js';

export const teacherRouter = Router();
teacherRouter.use(requireTeacher);
teacherRouter.use('/textbooks', textbooks('teacher'));

function accessibleClass(req: Request, classId: string): { cls: ClassRow; role: ClassRole } | null {
  const cls = getClassById(classId);
  if (!cls) return null;
  const role = getTeacherClassRole(classId, req.teacherId!);
  if (!role) return null;
  return { cls, role };
}

function requireOwnerClass(req: Request, res: Response, classId: string): ClassRow | null {
  const access = accessibleClass(req, classId);
  if (!access) {
    res.status(404).json({ error: 'Class not found' });
    return null;
  }
  if (access.role !== 'owner') {
    res.status(403).json({ error: 'Only the class owner can do this' });
    return null;
  }
  return access.cls;
}

function ownedContent(req: Request, contentId: string) {
  const content = getContentById(contentId);
  if (!content || content.teacher_id !== req.teacherId || content.deleted_at) return null;
  return content;
}

function accessibleContent(req: Request, contentId: string) {
  if (!canTeacherAccessContent(req.teacherId!, contentId)) return null;
  return getContentById(contentId) ?? null;
}

function promptsFromBody(bodyJson: string): string[] {
  const body = JSON.parse(bodyJson) as {
    kind: string;
    exercises?: { prompt: string }[];
    items?: { prompt: string }[];
    questions?: { prompt: string }[];
  };
  const list = body.kind === 'lesson' ? body.exercises : body.kind === 'listening' || body.kind === 'reading' ? body.questions : body.items;
  return (list ?? []).map((item) => item.prompt);
}

teacherRouter.get('/classes', (req, res) => {
  const classes = listClassesByTeacher(req.teacherId!).map((c) => ({
    ...c,
    teacher_invite_code: c.role === 'owner' ? c.teacher_invite_code : null,
  }));
  res.json({ classes });
});

teacherRouter.post('/classes', (req, res) => {
  const parsed = createClassSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const cls = createClass(req.teacherId!, parsed.data.name);
  res.status(201).json({ class: { ...cls, role: 'owner' as const } });
});

teacherRouter.post('/classes/join', (req, res) => {
  const parsed = joinClassAsTeacherSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const code = parsed.data.inviteCode.trim().toUpperCase();
  const cls = getClassByTeacherInviteCode(code);
  if (!cls) {
    res.status(404).json({ error: 'No class matches that invite code' });
    return;
  }
  if (cls.archived_at) {
    res.status(403).json({ error: 'This class is archived and not accepting new co-teachers' });
    return;
  }
  const existingRole = getTeacherClassRole(cls.id, req.teacherId!);
  if (existingRole) {
    res.json({
      class: {
        ...cls,
        teacher_invite_code: existingRole === 'owner' ? cls.teacher_invite_code : null,
        role: existingRole,
      },
      alreadyMember: true,
    });
    return;
  }
  addCoTeacher(cls.id, req.teacherId!);
  res.status(201).json({
    class: { ...cls, teacher_invite_code: null, role: 'co_teacher' as const },
    alreadyMember: false,
  });
});

teacherRouter.patch('/classes/:classId', (req, res) => {
  const cls = requireOwnerClass(req, res, req.params.classId);
  if (!cls) return;
  const parsed = updateClassSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  res.json({ class: { ...updateClass(cls.id, parsed.data)!, role: 'owner' as const } });
});

teacherRouter.post('/classes/:classId/rotate-join-code', (req, res) => {
  const cls = requireOwnerClass(req, res, req.params.classId);
  if (!cls) return;
  res.json({ class: { ...rotateJoinCode(cls.id)!, role: 'owner' as const } });
});

teacherRouter.get('/classes/:classId/teachers', (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  if (!access) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  res.json({ teachers: listClassTeachers(access.cls.id) });
});

teacherRouter.post('/classes/:classId/teachers', (req, res) => {
  const cls = requireOwnerClass(req, res, req.params.classId);
  if (!cls) return;
  const parsed = addCoTeacherSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const teacher = getTeacherByLogin(parsed.data.identifier);
  if (!teacher) {
    res.status(404).json({ error: 'No teacher account found with that username or email' });
    return;
  }
  if (getTeacherClassRole(cls.id, teacher.id)) {
    res.status(409).json({ error: 'That teacher already has access to this class' });
    return;
  }
  addCoTeacher(cls.id, teacher.id);
  res.status(201).json({ teachers: listClassTeachers(cls.id) });
});

teacherRouter.delete('/classes/:classId/teachers/:teacherId', (req, res) => {
  const cls = requireOwnerClass(req, res, req.params.classId);
  if (!cls) return;
  if (req.params.teacherId === cls.teacher_id) {
    res.status(400).json({ error: 'Cannot remove the class owner' });
    return;
  }
  if (!removeCoTeacher(cls.id, req.params.teacherId)) {
    res.status(404).json({ error: 'Co-teacher not found on this class' });
    return;
  }
  res.status(204).end();
});

teacherRouter.post('/classes/:classId/leave', (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  if (!access) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  if (access.role === 'owner') {
    res.status(400).json({ error: 'The class owner cannot leave their own class' });
    return;
  }
  removeCoTeacher(access.cls.id, req.teacherId!);
  res.status(204).end();
});

teacherRouter.post('/classes/:classId/teacher-invite-code', (req, res) => {
  const cls = requireOwnerClass(req, res, req.params.classId);
  if (!cls) return;
  res.json({ class: { ...rotateTeacherInviteCode(cls.id)!, role: 'owner' as const } });
});

teacherRouter.delete('/classes/:classId/teacher-invite-code', (req, res) => {
  const cls = requireOwnerClass(req, res, req.params.classId);
  if (!cls) return;
  res.json({ class: { ...revokeTeacherInviteCode(cls.id)!, role: 'owner' as const } });
});

teacherRouter.get('/classes/:classId/roster', (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  if (!access) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  res.json({ roster: getRoster(access.cls.id) });
});

teacherRouter.post('/classes/:classId/sign-in-sheets', (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  if (!access || access.cls.archived_at) return res.status(404).json({ error: 'Active class not found' });
  const parsed = printAccountsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid student selection' });
  res.set('Cache-Control', 'no-store').json(printAccounts(access.cls.id, parsed.data.ids));
});

teacherRouter.post('/classes/:classId/students/batch', async (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  if (!access || access.cls.archived_at) {
    res.status(404).json({ error: 'Active class not found' });
    return;
  }
  const parsed = batchRegisterStudentsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const { students, temporaryPassword } = parsed.data;
  const prepared = await Promise.all(students.map(async student => {
    const password = randomBytes(12).toString('base64url');
    const passwordHash = await hashPassword(password);
    return { ...student, password, passwordHash };
  }));
  const current = accessibleClass(req, req.params.classId);
  if (!current || current.cls.archived_at) {
    res.status(404).json({ error: 'Active class not found' });
    return;
  }
  const created = db.transaction(() => prepared.map(({ name, level, password, passwordHash }) => {
    const prefix = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'student';
    let username: string;
    do { username = prefix + '-' + randomBytes(3).toString('hex'); } while (getStudentByLogin(username));
    const student = createStudent(name, null, passwordHash, null, { username, level, temporaryPassword });
    enrollStudent(student.id, current.cls.id);
    return { id: student.id, name, level, username, password, temporaryPassword };
  }))();
  res.set('Cache-Control', 'no-store').status(201).json({ students: created });
});

teacherRouter.post('/classes/:classId/students/:studentId/reset-password', async (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  if (!access || !isEnrolled(req.params.studentId, access.cls.id)) {
    res.status(404).json({ error: 'Student not found in this class' });
    return;
  }
  const parsed = resetStudentPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const passwordHash = await hashPassword(parsed.data.newPassword);
  if (!accessibleClass(req, req.params.classId) || !isEnrolled(req.params.studentId, req.params.classId)) {
    res.status(404).json({ error: 'Student not found in this class' });
    return;
  }
  updateStudentPassword(req.params.studentId, passwordHash, parsed.data.temporaryPassword);
  res.status(204).end();
});

teacherRouter.delete('/classes/:classId/students/:studentId', (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  if (!access || !isEnrolled(req.params.studentId, access.cls.id)) {
    res.status(404).json({ error: 'Student not found in this class' });
    return;
  }
  unenrollStudent(req.params.studentId, access.cls.id);
  res.status(204).end();
});

teacherRouter.get('/classes/:classId/gradebook', (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  if (!access) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  const cls = access.cls;
  res.json({
    assignments: listAssignmentsByClass(cls.id).map((a) => ({ id: a.id, title: a.title, kind: a.kind, due_at: a.due_at })),
    roster: getRoster(cls.id),
    cells: getGradebookCells(cls.id),
  });
});

teacherRouter.get('/classes/:classId/announcements', (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  if (!access) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  res.json({ announcements: listAnnouncementsByClass(access.cls.id) });
});

teacherRouter.post('/classes/:classId/announcements', (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  if (!access) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  const parsed = createAnnouncementSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const { title, body, pinned } = parsed.data;
  res.status(201).json({ announcement: createAnnouncement(access.cls.id, title, body, pinned) });
});

function ownedAnnouncement(req: Request, announcementId: string) {
  const announcement = getAnnouncementById(announcementId);
  if (!announcement || !accessibleClass(req, announcement.class_id)) return null;
  return announcement;
}

teacherRouter.patch('/announcements/:announcementId', (req, res) => {
  const announcement = ownedAnnouncement(req, req.params.announcementId);
  if (!announcement) {
    res.status(404).json({ error: 'Announcement not found' });
    return;
  }
  const parsed = updateAnnouncementSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  res.json({ announcement: updateAnnouncement(announcement.id, parsed.data) });
});

teacherRouter.delete('/announcements/:announcementId', (req, res) => {
  const announcement = ownedAnnouncement(req, req.params.announcementId);
  if (!announcement) {
    res.status(404).json({ error: 'Announcement not found' });
    return;
  }
  deleteAnnouncement(announcement.id);
  res.status(204).end();
});

teacherRouter.get('/classes/:classId/assignments', (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  if (!access) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  const cls = access.cls;
  const flagCounts = countUnresolvedFlagsByAssignment(cls.id);
  const assignments = listAssignmentsByClass(cls.id).map((a) => ({
    ...a,
    unresolvedFlagCount: flagCounts[a.id] ?? 0,
  }));
  res.json({ assignments });
});

teacherRouter.get('/classes/:classId/assignments/:assignmentId/results', (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  if (!access) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  const cls = access.cls;
  const assignment = getAssignmentById(req.params.assignmentId);
  if (!assignment || assignment.class_id !== cls.id) {
    res.status(404).json({ error: 'Assignment not found' });
    return;
  }
  const content = getContentById(assignment.content_id);
  const prompts = content ? promptsFromBody(content.body_json) : [];
  const questions = getQuestionStatsForAssignment(assignment.id).map((q) => ({
    ...q,
    prompt: prompts[q.index] ?? `Question ${q.index + 1}`,
  }));
  const submissions = listSubmissionsForAssignment(assignment.id).map((s) => ({
    attemptId: s.id,
    studentId: s.student_id,
    studentName: s.studentName,
    text: s.submission_text,
    wordCount: countWords(s.submission_text ?? ''),
    submittedAt: s.completed_at,
    reviewedAt: s.reviewed_at,
    score: s.score,
    review: s.review_json ? JSON.parse(s.review_json) : null,
  }));
  res.json({ assignment, content, questions, submissions, flags: listFlagsForAssignment(assignment.id) });
});

// Marks a writing submission with the DELF grid: one band (0–3) per
// criterion, plus written feedback the student sees on the assignment.
teacherRouter.post('/attempts/:attemptId/review', (req, res) => {
  const attempt = getAttemptById(req.params.attemptId);
  const assignment = attempt ? getAssignmentById(attempt.assignment_id) : undefined;
  if (!attempt || !assignment || !accessibleClass(req, assignment.class_id)) {
    res.status(404).json({ error: 'Submission not found' });
    return;
  }
  const content = getContentById(assignment.content_id);
  const body = content ? hydrateContentBody(content) : null;
  if (!body || body.kind !== 'writing' || !attempt.completed_at) {
    res.status(400).json({ error: 'Only submitted writing can be reviewed' });
    return;
  }
  const parsed = reviewAttemptSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const score = bandsToPercent(body.level, parsed.data.bands);
  res.json({ attempt: reviewAttempt(attempt.id, score, parsed.data) });
});

teacherRouter.post('/classes/:classId/assignments', (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  if (!access) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  const parsed = createAssignmentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const content = accessibleContent(req, parsed.data.contentId);
  if (!content) {
    res.status(404).json({ error: 'Content not found' });
    return;
  }
  const { dueAt, maxAttempts, acceptLate } = parsed.data;
  const assignment = createAssignment(access.cls.id, content.id, { dueAt, maxAttempts, acceptLate });
  res.status(201).json({ assignment });
});

// Assigns one piece of content to several of the teacher's classes in one go.
// A class that already has it is skipped rather than given a second copy.
teacherRouter.post('/assignments/bulk', (req, res) => {
  const parsed = bulkAssignSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const content = accessibleContent(req, parsed.data.contentId);
  if (!content) {
    res.status(404).json({ error: 'Content not found' });
    return;
  }
  const classes = [...new Set(parsed.data.classIds)].map((id) => accessibleClass(req, id)?.cls ?? null);
  if (classes.some((c) => !c)) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  const { dueAt, maxAttempts, acceptLate } = parsed.data;
  const created: string[] = [];
  const skipped: string[] = [];
  db.transaction(() => {
    for (const cls of classes) {
      if (isContentAssignedToClass(cls!.id, content.id)) {
        skipped.push(cls!.id);
        continue;
      }
      createAssignment(cls!.id, content.id, { dueAt, maxAttempts, acceptLate });
      created.push(cls!.id);
    }
  })();
  res.status(201).json({ created, skipped });
});

// A rollover for a new term: same name pattern, fresh join code, no students.
// Assignments come across hidden and undated so the teacher sets the new
// timetable before students see anything.
teacherRouter.post('/classes/:classId/duplicate', (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  if (!access) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  const cls = access.cls;
  const parsed = duplicateClassSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const copy = db.transaction(() => {
    const created = createClass(req.teacherId!, parsed.data.name);
    let copiedAssignments = 0;
    if (parsed.data.copyAssignments) {
      for (const a of listAssignmentsByClass(cls.id).reverse()) {
        createAssignment(created.id, a.content_id, {
          maxAttempts: a.max_attempts,
          acceptLate: !!a.accept_late,
          visible: false,
        });
        copiedAssignments += 1;
      }
    }
    let copiedAnnouncements = 0;
    if (parsed.data.copyAnnouncements) {
      for (const a of listAnnouncementsByClass(cls.id).reverse()) {
        createAnnouncement(created.id, a.title, a.body, !!a.pinned);
        copiedAnnouncements += 1;
      }
    }
    return { class: created, copiedAssignments, copiedAnnouncements };
  })();
  res.status(201).json(copy);
});

teacherRouter.get('/classes/:classId/attention', (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  if (!access) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  const students = buildStudentReports(getClassActivity(access.cls.id)).map(({ assignments: _a, byKind: _k, ...summary }) => summary);
  res.json({ students });
});

teacherRouter.get('/classes/:classId/students/:studentId', (req, res) => {
  const access = accessibleClass(req, req.params.classId);
  const student = access ? buildStudentReports(getClassActivity(access.cls.id)).find((s) => s.id === req.params.studentId) : undefined;
  if (!student) {
    res.status(404).json({ error: 'Student not found in this class' });
    return;
  }
  res.json({ student });
});

function ownedStudentAssignment(req: Request, assignmentId: string, studentId: string) {
  const assignment = getAssignmentById(assignmentId);
  const access = assignment ? accessibleClass(req, assignment.class_id) : null;
  if (!assignment || !access || !isEnrolled(studentId, access.cls.id)) return null;
  return assignment;
}

// Gives one student one more attempt. If the assignment locks at its due
// date and that has passed, the student also gets a week to do it.
teacherRouter.post('/assignments/:assignmentId/students/:studentId/retake', (req, res) => {
  const assignment = ownedStudentAssignment(req, req.params.assignmentId, req.params.studentId);
  if (!assignment) {
    res.status(404).json({ error: 'Student not found on this assignment' });
    return;
  }
  if (assignment.max_attempts === null) {
    res.status(400).json({ error: 'This assignment has unlimited attempts already' });
    return;
  }
  const current = getOverride(assignment.id, req.params.studentId);
  const effectiveDue = current?.due_at ?? assignment.due_at;
  const lockedByDate = !assignment.accept_late && !!effectiveDue && new Date(effectiveDue).getTime() < Date.now();
  const override = upsertOverride(assignment.id, req.params.studentId, {
    extraAttempts: (current?.extra_attempts ?? 0) + 1,
    ...(lockedByDate ? { dueAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString() } : {}),
  });
  res.json({ override });
});

teacherRouter.put('/assignments/:assignmentId/students/:studentId/override', (req, res) => {
  const assignment = ownedStudentAssignment(req, req.params.assignmentId, req.params.studentId);
  if (!assignment) {
    res.status(404).json({ error: 'Student not found on this assignment' });
    return;
  }
  const parsed = assignmentOverrideSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  res.json({ override: upsertOverride(assignment.id, req.params.studentId, { dueAt: parsed.data.dueAt }) });
});

teacherRouter.delete('/assignments/:assignmentId/students/:studentId/override', (req, res) => {
  const assignment = ownedStudentAssignment(req, req.params.assignmentId, req.params.studentId);
  if (!assignment) {
    res.status(404).json({ error: 'Student not found on this assignment' });
    return;
  }
  deleteOverride(assignment.id, req.params.studentId);
  res.status(204).end();
});

teacherRouter.patch('/assignments/:assignmentId', (req, res) => {
  const assignment = getAssignmentById(req.params.assignmentId);
  if (!assignment || !accessibleClass(req, assignment.class_id)) {
    res.status(404).json({ error: 'Assignment not found' });
    return;
  }
  const parsed = updateAssignmentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  res.json({ assignment: updateAssignment(assignment.id, parsed.data) });
});

teacherRouter.delete('/assignments/:assignmentId', (req, res) => {
  const assignment = getAssignmentById(req.params.assignmentId);
  if (!assignment || !accessibleClass(req, assignment.class_id)) {
    res.status(404).json({ error: 'Assignment not found' });
    return;
  }
  deleteAssignment(assignment.id);
  res.status(204).end();
});

teacherRouter.post('/flags/:flagId/resolve', (req, res) => {
  const flag = getFlagById(req.params.flagId);
  if (!flag) {
    res.status(404).json({ error: 'Flag not found' });
    return;
  }
  const assignment = getAssignmentById(flag.assignment_id);
  if (!assignment || !accessibleClass(req, assignment.class_id)) {
    res.status(404).json({ error: 'Flag not found' });
    return;
  }
  res.json({ flag: resolveFlag(flag.id) });
});

teacherRouter.get('/content', (req, res) => {
  res.json({ content: listContentByTeacher(req.teacherId!) });
});

async function contentUpload(req: Request, res: Response) {
  try {
    return await readContentUpload(req);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid audio upload' });
    return null;
  }
}

teacherRouter.post('/content', parseContentUpload, async (req, res) => {
  const upload = await contentUpload(req, res);
  if (!upload) return;
  const parsed = createContentSchema.safeParse(upload.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const { title, subtitle, body } = parsed.data;
  if (body.kind === 'reading' && body.document && !canTeacherUseTextbook(req.teacherId!, body.document.textbookId)) {
    res.status(404).json({ error: 'Reading document not found' });
    return;
  }
  const audioConfig = body.kind === 'listening' ? body.audio : undefined;
  if (!!audioConfig !== !!upload.audio) {
    res.status(400).json({ error: 'Include the audio file and its playback settings together.' });
    return;
  }
  if (audioConfig && upload.audio) audioConfig.name = upload.audio.name;
  const content = createContent(req.teacherId!, title, subtitle, body, upload.audio);
  res.status(201).json({ content });
});

teacherRouter.get('/content/:contentId', (req, res) => {
  const content = accessibleContent(req, req.params.contentId);
  if (!content) {
    res.status(404).json({ error: 'Content not found' });
    return;
  }
  res.json({ content: { ...content, body: hydrateContentBody(content) } });
});

teacherRouter.get('/content/:contentId/audio', (req, res) => {
  const content = accessibleContent(req, req.params.contentId);
  sendListeningAudio(req, res, content?.kind === 'listening' ? getContentAudio(content.id) : undefined);
});

teacherRouter.put('/content/:contentId', parseContentUpload, async (req, res) => {
  const upload = await contentUpload(req, res);
  if (!upload) return;
  const content = accessibleContent(req, req.params.contentId);
  if (!content) {
    res.status(404).json({ error: 'Content not found' });
    return;
  }
  const parsed = updateContentSchema.safeParse(upload.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const { body } = parsed.data;
  if (body?.kind === 'reading' && body.document && !canTeacherUseTextbook(req.teacherId!, body.document.textbookId)) {
    res.status(404).json({ error: 'Reading document not found' });
    return;
  }
  const audioConfig = body?.kind === 'listening' ? body.audio : undefined;
  const previous = audioConfig && content.kind === 'listening' ? hydrateContentBody(content) : undefined;
  const savedName = previous?.kind === 'listening' ? previous.audio?.name : undefined;
  if ((upload.audio && !audioConfig) || (audioConfig && !upload.audio && !savedName)) {
    res.status(400).json({ error: 'Include the audio file and its playback settings together.' });
    return;
  }
  if (audioConfig) audioConfig.name = upload.audio?.name ?? savedName!;
  res.json({ content: updateContent(content.id, parsed.data, upload.audio) });
});

teacherRouter.post('/content/:contentId/duplicate', (req, res) => {
  const content = accessibleContent(req, req.params.contentId);
  if (!content) {
    res.status(404).json({ error: 'Content not found' });
    return;
  }
  const parsed = duplicateContentSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const title = parsed.data.title ?? `${content.title.slice(0, 190)} (copy)`;
  res.status(201).json({ content: createContent(req.teacherId!, title, content.subtitle, hydrateContentBody(content),
    content.kind === 'listening' ? getContentAudio(content.id) : undefined) });
});

teacherRouter.delete('/content/:contentId', (req, res) => {
  const content = ownedContent(req, req.params.contentId);
  if (!content) {
    res.status(404).json({ error: 'Content not found' });
    return;
  }
  deleteContent(content.id);
  res.status(204).end();
});

function unownedReadingIds(req: Request, questions: { readingId?: string | null }[]): string[] {
  const ids = new Set(questions.map((q) => q.readingId).filter((id): id is string => !!id));
  return [...ids].filter((id) => accessibleContent(req, id)?.kind !== 'reading');
}

teacherRouter.get('/bank', (req, res) => {
  res.json({ questions: listBankQuestions(req.teacherId!) });
});

teacherRouter.post('/bank', (req, res) => {
  const parsed = bankQuestionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  if (unownedReadingIds(req, [parsed.data]).length) {
    res.status(404).json({ error: 'Reading article not found' });
    return;
  }
  res.status(201).json({ question: createBankQuestion(req.teacherId!, parsed.data) });
});

teacherRouter.post('/bank/import', (req, res) => {
  const parsed = importBankSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  if (unownedReadingIds(req, parsed.data.questions).length) {
    res.status(404).json({ error: 'Reading article not found' });
    return;
  }
  res.status(201).json(importBankQuestions(req.teacherId!, parsed.data.questions));
});

teacherRouter.put('/bank/:questionId', (req, res) => {
  const existing = getBankQuestion(req.params.questionId);
  if (!existing || existing.teacherId !== req.teacherId) {
    res.status(404).json({ error: 'Question not found' });
    return;
  }
  const parsed = bankQuestionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  if (unownedReadingIds(req, [parsed.data]).length) {
    res.status(404).json({ error: 'Reading article not found' });
    return;
  }
  res.json({ question: updateBankQuestion(existing.id, parsed.data) });
});

teacherRouter.post('/bank/delete', (req, res) => {
  const parsed = deleteBankSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  res.json({ removed: deleteBankQuestions(req.teacherId!, parsed.data.ids) });
});

teacherRouter.route('/assignments/:id/notes').all((req, res) => {
  const a = getAssignmentById(req.params.id);
  if (!a || !accessibleClass(req, a.class_id)) {
    res.sendStatus(404);
    return;
  }
  if (req.method === 'POST') {
    const { message, studentId } = req.body ?? {};
    if (
      typeof message !== 'string' ||
      !message.trim() ||
      message.length > 2000 ||
      typeof studentId !== 'string' ||
      !db.prepare('SELECT 1 FROM enrollments WHERE class_id=? AND student_id=?').get(a.class_id, studentId)
    ) {
      res.sendStatus(400);
      return;
    }
    db.prepare(
      "INSERT INTO assignment_notes(assignment_id,student_id,author,message) VALUES(?,?,'Teacher',?)",
    ).run(a.id, studentId, message.trim());
  }
  res.json({
    notes: db
      .prepare(
        'SELECT n.*,s.name FROM assignment_notes n JOIN students s ON s.id=n.student_id WHERE assignment_id=? ORDER BY n.id',
      )
      .all(a.id),
  });
});

teacherRouter.get('/assignments/:id/audio', (req, res) => {
  const assignment = getAssignmentById(req.params.id);
  const audio = assignment && accessibleClass(req, assignment.class_id)
    ? getContentAudio(assignment.content_id) : undefined;
  sendListeningAudio(req, res, audio);
});

teacherRouter.get('/assignments/:id/preview', (req, res) => {
  const assignment = getAssignmentById(req.params.id);
  if (!assignment || !accessibleClass(req, assignment.class_id)) {
    res.sendStatus(404);
    return;
  }
  const content = getContentById(assignment.content_id);
  if (!content) {
    res.sendStatus(404);
    return;
  }
  const body = hydrateContentBody(content);
  if (body.kind === 'writing') delete body.modelAnswer;
  res.json({
    assignment,
    content: { title: content.title, subtitle: content.subtitle, kind: content.kind, body },
    previousAttempt: null,
    policy: {
      effectiveDueAt: assignment.due_at,
      attemptsUsed: 0,
      attemptsAllowed: assignment.max_attempts,
      attemptsLeft: assignment.max_attempts,
      closed: null,
    },
  });
});
