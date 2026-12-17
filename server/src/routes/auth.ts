import { pendingAccount, redeemSetup } from '../db/queries/studentSetup.js';
import { setupCodeSchema, redeemSetupSchema } from '../lib/validation.js';
import { Router } from 'express';
import { requireStudent, requireTeacher } from '../auth/middleware.js';
import { hashPassword, verifyPassword } from '../auth/hash.js';
import { signToken, verifyToken } from '../auth/jwt.js';
import { config } from '../config.js';
import { authLimiters } from './rateLimits.js';
import { generateRecoveryCode, hashRecoveryCode, verifyRecoveryCode } from '../lib/recoveryCode.js';
import {
  countTeachers,
  createTeacher,
  getTeacherByLogin,
  getTeacherById,
  updateTeacherPassword,
  updateTeacherRecoveryCodeHash,
} from '../db/queries/teachers.js';
import {
  createStudent,
  finishTemporaryPassword,
  getStudentByLogin,
  getStudentById,
  updateStudentPassword,
  updateStudentRecoveryCodeHash,
} from '../db/queries/students.js';
import {
  changePasswordSchema,
  loginSchema,
  regenerateRecoveryCodeSchema,
  resetWithRecoveryCodeSchema,
  studentRegisterSchema,
  teacherRegisterSchema,
  temporaryPasswordSchema,
} from '../lib/validation.js';

export const authRouter = Router();

authRouter.use(authLimiters);

function accountProfile({ id, name, email, username, level }: {
  id: string; name: string; email: string | null; username: string | null; level?: string | null;
}) {
  return { id, name, email, username, ...(level ? { level } : {}) };
}

function teacherSignupAllowed(signupCode: string | undefined): boolean {
  if (countTeachers() === 0) return true;
  return !!config.teacherSignupCode && signupCode === config.teacherSignupCode;
}

authRouter.post('/teacher/register', async (req, res) => {
  const parsed = teacherRegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const { name, email, username, password, signupCode } = parsed.data;

  if (!teacherSignupAllowed(signupCode)) {
    res.status(403).json({ error: 'Teacher signup requires an invite code on this server' });
    return;
  }

  if ((email && getTeacherByLogin(email)) || (username && getTeacherByLogin(username))) {
    res.status(409).json({ error: 'An account with this username or email already exists' });
    return;
  }

  const recoveryCode = generateRecoveryCode();
  const passwordHash = await hashPassword(password);

  // Hashing yields the event loop, so another signup can land in between —
  // re-check right before the insert, with nothing awaited in between, or two
  // concurrent first-time signups would both count as "the first teacher".
  if (!teacherSignupAllowed(signupCode)) {
    res.status(403).json({ error: 'Teacher signup requires an invite code on this server' });
    return;
  }
  let teacher;
  try {
    teacher = createTeacher(name, email ?? null, passwordHash, hashRecoveryCode(recoveryCode), username);
  } catch {
    res.status(409).json({ error: 'An account with this username or email already exists' });
    return;
  }
  const token = signToken({ sub: teacher.id, role: 'teacher', tokenVersion: teacher.token_version });
  res
    .status(201)
    .json({ token, teacher: accountProfile(teacher), recoveryCode });
});

authRouter.post('/teacher/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const teacher = getTeacherByLogin(parsed.data.identifier);
  if (!teacher || !await verifyPassword(parsed.data.password, teacher.password_hash)) {
    res.status(401).json({ error: 'Invalid username, email or password' });
    return;
  }
  const token = signToken({ sub: teacher.id, role: 'teacher', tokenVersion: teacher.token_version });
  res.json({ token, teacher: accountProfile(teacher) });
});

authRouter.post('/student/register', async (req, res) => {
  const parsed = studentRegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const { name, email, username, password } = parsed.data;
  if ((email && getStudentByLogin(email)) || (username && getStudentByLogin(username))) {
    res.status(409).json({ error: 'An account with this username or email already exists' });
    return;
  }
  const recoveryCode = generateRecoveryCode();
  let student;
  try {
    student = createStudent(name, email ?? null, await hashPassword(password), hashRecoveryCode(recoveryCode), { username });
  } catch {
    res.status(409).json({ error: 'An account with this username or email already exists' });
    return;
  }
  const token = signToken({ sub: student.id, role: 'student', tokenVersion: student.token_version });
  res
    .status(201)
    .json({ token, student: accountProfile(student), recoveryCode });
});

authRouter.post('/student/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const student = getStudentByLogin(parsed.data.identifier);
  if (!student || !await verifyPassword(parsed.data.password, student.password_hash)) {
    res.status(401).json({ error: 'Invalid username, email or password' });
    return;
  }
  if (student.must_change_password) {
    res.set('Cache-Control', 'no-store').json({ requiresPasswordChange: true });
    return;
  }
  const token = signToken({ sub: student.id, role: 'student', tokenVersion: student.token_version });
  res.json({ token, student: accountProfile(student) });
});

const invalidSetup = { error: 'This code has expired or already been used. Sign in or ask your teacher for a new slip.' };

authRouter.post('/student/setup', (req, res) => {
  const parsed = setupCodeSchema.safeParse(req.body);
  const account = parsed.success && pendingAccount(parsed.data.code);
  if (!account) return res.status(401).json(invalidSetup);
  res.set('Cache-Control', 'no-store').json({ name: account.name, className: account.className });
});

authRouter.post('/student/setup/finish', async (req, res) => {
  const parsed = redeemSetupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { code, newPassword } = parsed.data;
  if (!pendingAccount(code)) return res.status(401).json(invalidSetup);
  const recoveryCode = generateRecoveryCode();
  const student = redeemSetup(code, await hashPassword(newPassword), hashRecoveryCode(recoveryCode));
  if (!student) return res.status(401).json(invalidSetup);
  const token = signToken({ sub: student.id, role: 'student', tokenVersion: student.token_version });
  res.set('Cache-Control', 'no-store').json({ token, student: accountProfile(student), recoveryCode });
});

authRouter.post('/student/set-permanent-password', async (req, res) => {
  const parsed = temporaryPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const { identifier, currentPassword, newPassword } = parsed.data;
  const student = getStudentByLogin(identifier);
  if (!student?.must_change_password || !await verifyPassword(currentPassword, student.password_hash)) {
    res.status(401).json({ error: 'Invalid username or temporary password' });
    return;
  }
  if (await verifyPassword(newPassword, student.password_hash)) {
    res.status(400).json({ error: 'Choose a password that differs from your temporary password.' });
    return;
  }
  const recoveryCode = generateRecoveryCode();
  const passwordHash = await hashPassword(newPassword);
  if (!finishTemporaryPassword(student.id, student.token_version, passwordHash, hashRecoveryCode(recoveryCode))) {
    res.status(409).json({ error: 'Your password changed. Sign in with your latest credentials.' });
    return;
  }
  const updated = getStudentById(student.id)!;
  const token = signToken({ sub: updated.id, role: 'student', tokenVersion: updated.token_version });
  res.set('Cache-Control', 'no-store').json({ token, student: accountProfile(updated), recoveryCode });
});

// Recovery codes are single-use: a successful reset immediately issues a
// replacement so an intercepted code can't be reused, and stops the account
// being permanently unrecoverable after one reset.
authRouter.post('/teacher/reset-with-recovery-code', async (req, res) => {
  const parsed = resetWithRecoveryCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const teacher = getTeacherByLogin(parsed.data.identifier);
  if (!teacher?.recovery_code_hash || !await verifyRecoveryCode(parsed.data.recoveryCode, teacher.recovery_code_hash)) {
    res.status(401).json({ error: 'Invalid username, email or recovery code' });
    return;
  }
  updateTeacherPassword(teacher.id, await hashPassword(parsed.data.newPassword));
  const recoveryCode = generateRecoveryCode();
  updateTeacherRecoveryCodeHash(teacher.id, hashRecoveryCode(recoveryCode));
  const updated = getTeacherById(teacher.id)!;
  const token = signToken({ sub: updated.id, role: 'teacher', tokenVersion: updated.token_version });
  res.json({ token, teacher: accountProfile(updated), recoveryCode });
});

authRouter.post('/student/reset-with-recovery-code', async (req, res) => {
  const parsed = resetWithRecoveryCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const student = getStudentByLogin(parsed.data.identifier);
  if (!student?.recovery_code_hash || !await verifyRecoveryCode(parsed.data.recoveryCode, student.recovery_code_hash)) {
    res.status(401).json({ error: 'Invalid username, email or recovery code' });
    return;
  }
  if (!updateStudentPassword(student.id, await hashPassword(parsed.data.newPassword), false, student.token_version)) {
    res.status(409).json({ error: 'Your password changed. Sign in with your latest credentials.' });
    return;
  }
  const recoveryCode = generateRecoveryCode();
  updateStudentRecoveryCodeHash(student.id, hashRecoveryCode(recoveryCode));
  const updated = getStudentById(student.id)!;
  const token = signToken({ sub: updated.id, role: 'student', tokenVersion: updated.token_version });
  res.json({ token, student: accountProfile(updated), recoveryCode });
});

authRouter.post('/teacher/regenerate-recovery-code', requireTeacher, async (req, res) => {
  const parsed = regenerateRecoveryCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const teacher = getTeacherById(req.teacherId!)!;
  if (!await verifyPassword(parsed.data.currentPassword, teacher.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect' });
    return;
  }
  const recoveryCode = generateRecoveryCode();
  updateTeacherRecoveryCodeHash(teacher.id, hashRecoveryCode(recoveryCode));
  res.json({ recoveryCode });
});

authRouter.post('/student/regenerate-recovery-code', requireStudent, async (req, res) => {
  const parsed = regenerateRecoveryCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const student = getStudentById(req.studentId!)!;
  if (!await verifyPassword(parsed.data.currentPassword, student.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect' });
    return;
  }
  const recoveryCode = generateRecoveryCode();
  updateStudentRecoveryCodeHash(student.id, hashRecoveryCode(recoveryCode));
  res.json({ recoveryCode });
});

authRouter.post('/teacher/change-password', requireTeacher, async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const teacher = getTeacherById(req.teacherId!)!;
  if (!await verifyPassword(parsed.data.currentPassword, teacher.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect' });
    return;
  }
  updateTeacherPassword(teacher.id, await hashPassword(parsed.data.newPassword));
  const updated = getTeacherById(teacher.id)!;
  const token = signToken({ sub: updated.id, role: 'teacher', tokenVersion: updated.token_version });
  res.json({ token });
});

authRouter.post('/student/change-password', requireStudent, async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const student = getStudentById(req.studentId!)!;
  if (!await verifyPassword(parsed.data.currentPassword, student.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect' });
    return;
  }
  if (!updateStudentPassword(student.id, await hashPassword(parsed.data.newPassword), false, student.token_version)) {
    res.status(409).json({ error: 'Your password changed. Sign in with your latest credentials.' });
    return;
  }
  const updated = getStudentById(student.id)!;
  const token = signToken({ sub: updated.id, role: 'student', tokenVersion: updated.token_version });
  res.json({ token });
});

authRouter.get('/me', (req, res) => {
  const header = req.header('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : null;
  const payload = token ? verifyToken(token) : null;
  if (!payload) {
    res.status(401).json({ error: 'Missing or invalid token' });
    return;
  }

  if (payload.role === 'teacher') {
    const teacher = getTeacherById(payload.sub);
    if (!teacher || teacher.token_version !== payload.tokenVersion) {
      res.status(401).json({ error: 'Session expired, please log in again' });
      return;
    }
    res.json({ role: 'teacher', ...accountProfile(teacher) });
    return;
  }

  const student = getStudentById(payload.sub);
  if (!student || student.must_change_password || student.token_version !== payload.tokenVersion) {
    res.status(401).json({ error: 'Session expired, please log in again' });
    return;
  }
  res.json({ role: 'student', ...accountProfile(student) });
});
