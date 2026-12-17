import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { RecoveryCodeReveal } from '../../components/classroom/RecoveryCodeReveal';
import { useClassroomStore } from '../../stores/classroomStore';
import type { ClassroomProfile } from '../../types/classroom';

function classroomAddress(value: string | null) {
  if (!value) return '';
  try {
    const url = new URL(value);
    const demo = import.meta.env.DEV && value === location.origin + '/sample';
    if ((!demo && url.protocol !== 'https:') || url.username || url.password || url.search || url.hash) return '';
    return url.href.replace(/\/+$/, '');
  } catch { return ''; }
}

// An incoming code may be for a different school. Never attach the browser's
// current classroom credentials or change sessions until setup succeeds.
async function setupRequest<T>(server: string, code: string, newPassword?: string): Promise<T> {
  const response = await fetch(server + '/api/auth/student/setup' + (newPassword ? '/finish' : ''), {
    method: 'POST', redirect: 'error', credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, newPassword }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'Could not set your password.');
  return result;
}

export function StudentSetup() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [{ server, code }] = useState(() => ({
    server: classroomAddress(params.get('server')), code: params.get('code') ?? '',
  }));
  const [account, setAccount] = useState<{ name: string; className: string }>();
  const [attempt, retry] = useState(0);
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<{ student: ClassroomProfile; token: string; recoveryCode: string }>();

  useEffect(() => {
    if (!server || !/^[\w-]{43}$/.test(code)) {
      setError('Scan the QR code on your student slip to set up your account.');
      return;
    }
    navigate('/classes/setup', { replace: true });
    let active = true;
    setOffline(false);
    setError('');
    setupRequest<{ name: string; className: string }>(server, code).then(data => {
      if (active) setAccount(data);
    }).catch(e => {
      if (!active) return;
      if (e instanceof TypeError) setOffline(true);
      else setError(e.message);
    });
    return () => { active = false; };
  }, [server, code, navigate, attempt]);

  async function finish(data: FormData) {
    const password = String(data.get('password'));
    if (password !== data.get('confirm')) {
      setError('Enter the same password in both fields.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await setupRequest<NonNullable<typeof session>>(server, code, password);
      const store = useClassroomStore.getState();
      store.setConnection(server);
      store.markCertTrusted();
      store.setAuth('student', result.token, result.student);
      setSession(result);
    } catch (e) {
      setError(e instanceof Error && !(e instanceof TypeError) ? e.message : 'Check your connection and try again.');
    } finally { setBusy(false); }
  }

  return (
    <main className="max-w-md mx-auto px-5 py-12">
      <h1 className="font-display text-3xl mb-5">Bonjour Survival</h1>
      {session ? (
        <RecoveryCodeReveal code={session.recoveryCode} identifier={session.student.username || session.student.email || session.student.name}
          backendUrl={server} onDone={() => navigate('/classes', { replace: true })} doneLabel="Go to my classes" />
      ) : (
        <section className="card p-5 space-y-4">
          {account && (
            <form className="space-y-4" onSubmit={e => { e.preventDefault(); void finish(new FormData(e.currentTarget)); }}>
              <h2 className="text-xl font-semibold">Bonjour, {account.name}!</h2>
              <p className="text-sm">Create a password for {account.className}. Only continue if this is your name and your school’s server.</p>
              <p className="text-xs text-secondary break-all">{server}</p>
              <label className="block text-sm">New password
                <input className="ios-input w-full mt-1" name="password" type="password" autoComplete="new-password" minLength={8} required placeholder="At least 8 characters" />
              </label>
              <label className="block text-sm">Confirm password
                <input className="ios-input w-full mt-1" name="confirm" type="password" autoComplete="new-password" minLength={8} required />
              </label>
              <Button className="w-full" disabled={busy}>{busy ? 'Signing in…' : 'Create password and sign in'}</Button>
            </form>
          )}
          {!account && !error && !offline && <p role="status">Connecting to your class…</p>}
          {offline && (
            <>
              <p>Can’t reach the classroom server. Check your school network. If your teacher uses a local certificate, open the server first.</p>
              <a className="block underline break-all" target="_blank" rel="noreferrer" href={server}>{server}</a>
              <Button onClick={() => retry(n => n + 1)}>Try again</Button>
            </>
          )}
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Link className="text-sm underline" to="/classes">Back to classes</Link>
        </section>
      )}
    </main>
  );
}
