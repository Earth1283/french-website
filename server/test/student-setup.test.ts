import request from 'supertest';
import { expect, it } from 'vitest';
import { createTestApp } from './setup.js';

it('restricts printed codes to pending students and accepts only one password setup across reprints', async () => {
  const { app, db } = await createTestApp();
  const api = request(app);
  async function teacher(username: string) {
    const res = await api.post('/api/auth/teacher/register').send({
      name: username, username, password: 'teacher-password', signupCode: 'test-invite-code',
    }).expect(201);
    return { Authorization: 'Bearer ' + res.body.token };
  }
  const owner = await teacher('teacher-one');
  const other = await teacher('teacher-two');
  const cls = await api.post('/api/teacher/classes').set(owner).send({ name: 'French' }).expect(201);
  const path = '/api/teacher/classes/' + cls.body.class.id;
  const batch = await api.post(path + '/students/batch').set(owner).send({
    students: [{ name: 'Léa', level: 'A1' }, { name: 'Alex', level: 'B2' }],
  }).expect(201);
  const [first, second] = batch.body.students;
  const sheets = path + '/sign-in-sheets';
  await api.post(sheets).set(other).send({}).expect(404);
  const print = async (id: string) => {
    const sheet = await api.post(sheets).set(owner).send({ ids: [id] }).expect(200);
    expect(sheet.body.accounts).toHaveLength(1);
    expect(sheet.body.accounts[0]).not.toHaveProperty('password');
    return sheet.body.accounts[0].code;
  };
  const setup = '/api/auth/student/setup';
  const code = await print(first.id);
  const copy = await print(first.id);
  expect(copy).not.toBe(code);
  await api.post(setup).send({ code }).expect(200, { name: first.name, className: 'French' });
  await api.post(setup + '/finish').send({ code, newPassword: 'short' }).expect(400);
  const finish = (value: string) => api.post(setup + '/finish').send({ code: value, newPassword: 'student-password' });
  const results = await Promise.all([finish(code), finish(copy)]);
  expect(results.map(r => r.status).sort()).toEqual([200, 401]);
  const session = results.find(r => r.status === 200)!.body;
  expect(session.student.id).toBe(first.id);
  expect(session.recoveryCode).toBeTruthy();
  await api.get('/api/student/classes').set('Authorization', 'Bearer ' + session.token).expect(200);
  await finish(code).expect(401);
  expect(await print(first.id)).toBeNull();
  await api.post('/api/auth/student/login').send({ identifier: first.username, password: first.password }).expect(401);
  const expired = await print(second.id);
  db.prepare('UPDATE student_setup_codes SET expires = 0').run();
  await finish(expired).expect(401);
  const removed = await print(second.id);
  await api.delete(path + '/students/' + second.id).set(owner).expect(204);
  await finish(removed).expect(401);
}, 15000);
