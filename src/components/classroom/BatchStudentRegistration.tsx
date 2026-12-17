import { SignInSheets } from './SignInSheets';
import { useState } from 'react';
import { Download, UserPlus } from 'lucide-react';
import { classroomApi, ClassroomApiError } from '../../services/classroom';
import { STUDENT_LEVELS, type StudentLevel } from '../../types/classroom';
import { Button } from '../ui/Button';

interface RegisteredStudent {
  id: string;
  name: string;
  level: StudentLevel;
  username: string;
  password: string;
  temporaryPassword: boolean;
}

export function BatchStudentRegistration({ classId, className, hasStudents, onRegistered }: {
  classId: string; className: string; hasStudents: boolean; onRegistered: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState(true);
  const [saving, setSaving] = useState(false);
  const [credentials, setCredentials] = useState<RegisteredStudent[] | null>(null);
  const [error, setError] = useState('');

  async function register() {
    if (saving) return;
    setError('');
    const rows = lines.split(/\r?\n/);
    const students = [];
    for (const [index, row] of rows.entries()) {
      if (!row.trim()) continue;
      const separator = row.lastIndexOf(',');
      const name = separator >= 0 ? row.slice(0, separator).trim() : '';
      const level = STUDENT_LEVELS.find(value => value === row.slice(separator + 1).trim().toUpperCase());
      if (!name || name.length > 120 || !level) {
        setError(`Line ${index + 1} needs a name and a level from A1 to C2, separated by a comma.`);
        return;
      }
      students.push({ name, level });
    }
    if (!students.length || students.length > 50) {
      setError('Enter between 1 and 50 students.');
      return;
    }
    setSaving(true);
    try {
      const result = await classroomApi.post<{ students: RegisteredStudent[] }>(
        `/api/teacher/classes/${classId}/students/batch`, { students, temporaryPassword },
      );
      setCredentials(result.students);
      setLines('');
      void onRegistered().catch(() => {
        setError('The accounts were created. Reopen the roster to refresh the student list.');
      });
    } catch (err) {
      setError(err instanceof ClassroomApiError ? err.message : 'Could not register students.');
    } finally {
      setSaving(false);
    }
  }

  function download() {
    if (!credentials) return;
    const text = [
      className + ' student sign-in details',
      '',
      ...credentials.map(student =>
        `${student.name} (${student.level})\nUsername: ${student.username}\n${student.temporaryPassword ? 'Temporary password' : 'Password'}: ${student.password}\n`,
      ),
    ].join('\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'student-sign-in-details.txt';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (!open) {
    return (
      <>
        {hasStudents && <SignInSheets classId={classId} className={className} />}
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)} className="mb-3">
          <UserPlus size={15} /> Register students
        </Button>
      </>
    );
  }

  return (
    <section className="inset-group p-4 space-y-3 mb-3" aria-labelledby="batch-students-title">
      <h2 id="batch-students-title" className="text-lg font-semibold">
        {credentials ? 'Student sign-in details' : 'Register students'}
      </h2>
      {credentials ? (
        <>
          <p className="text-sm text-secondary" role="status">
            {credentials.length} {credentials.length === 1 ? 'student was' : 'students were'} enrolled. Save these details before closing.
          </p>
          {temporaryPassword && <SignInSheets classId={classId} className={className} ids={credentials.map(s => s.id)} />}
          <dl className="divide-y divide-[var(--border)]">
            {credentials.map(student => (
              <div key={student.id} className="grid sm:grid-cols-[1fr_1.5fr] items-start gap-1 sm:gap-4 py-2">
                <dt className="text-sm font-semibold break-words">{student.name} · {student.level}</dt>
                <dd className="text-sm text-secondary break-words">
                  Username <code>{student.username}</code><br />
                  {student.temporaryPassword ? 'Temporary password' : 'Password'} <code>{student.password}</code>
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={download}><Download size={15} /> Download sign-in details</Button>
            <Button size="sm" variant="secondary" onClick={() => { setCredentials(null); setOpen(false); setError(''); }}>Done</Button>
          </div>
        </>
      ) : (
        <form className="space-y-3" onSubmit={event => { event.preventDefault(); void register(); }}>
          <label htmlFor="batch-student-rows" className="block text-sm font-medium">Student names and levels</label>
          <p id="batch-student-format" className="text-xs text-muted">Enter one student per line using Name, Level. Use levels A1 through C2.</p>
          <textarea id="batch-student-rows" aria-describedby="batch-student-format"
            className="ios-input py-2 text-sm w-full" rows={5} required
            placeholder={'Léa Petit, A1\nAlex Lee, B2'} value={lines} onChange={event => setLines(event.target.value)} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={temporaryPassword} onChange={event => setTemporaryPassword(event.target.checked)} />
            Use temporary passwords
          </label>
          <p className="text-xs text-muted">Each student gets a username and a generated password. Keep temporary passwords enabled to print one-time QR codes for password setup.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" type="submit" disabled={saving || !lines.trim()}>
              <UserPlus size={15} /> {saving ? 'Registering…' : 'Create accounts'}
            </Button>
            <Button size="sm" type="button" variant="secondary" disabled={saving}
              onClick={() => { setOpen(false); setError(''); }}>Cancel</Button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </section>
  );
}
