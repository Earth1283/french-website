import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { NO_OVERSHOOT_SPRING, COLLAPSE } from '../../utils/motion';
import { LogIn, ShieldQuestion, ChevronDown, ChevronUp, KeyRound } from 'lucide-react';
import { useClassroomStore } from '../../stores/classroomStore';
import { classroomApi, ClassroomApiError, classroomLoginField } from '../../services/classroom';
import { Button } from '../../components/ui/Button';
import { ClassroomPrivacyNotice } from '../../components/classroom/ClassroomPrivacyNotice';
import type { ClassroomProfile } from '../../types/classroom';
import { RecoveryCodeReveal } from '../../components/classroom/RecoveryCodeReveal';

type Role = 'teacher' | 'student';
type Mode = 'login' | 'register';
type View = 'form' | 'forgot-password' | 'temporary-password' | 'recovery-reveal';

export function ClassroomAuth() {
  const navigate = useNavigate();
  const { backendUrl, certTrusted, setAuth } = useClassroomStore();

  const [role, setRole] = useState<Role>('student');
  const [mode, setMode] = useState<Mode>('login');
  const [view, setView] = useState<View>('form');
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [signupCode, setSignupCode] = useState('');
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [revealCode, setRevealCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  if (!backendUrl || !certTrusted) {
    return <Navigate to="/classes/connect" replace />;
  }

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      if (role === 'teacher') {
        if (mode === 'login') {
          const res = await classroomApi.teacherLogin(identifier, password);
          setAuth('teacher', res.token, res.teacher);
          navigate('/classes');
        } else {
          const res = await classroomApi.teacherRegister({ name, username: identifier, password, signupCode: signupCode || undefined });
          setAuth('teacher', res.token, res.teacher);
          setRevealCode(res.recoveryCode);
          setView('recovery-reveal');
        }
      } else {
        if (mode === 'login') {
          const res = await classroomApi.studentLogin(identifier, password);
          if ('requiresPasswordChange' in res) {
            setNewPassword('');
            setView('temporary-password');
            return;
          }
          setAuth('student', res.token, res.student);
          navigate('/classes');
        } else {
          const res = await classroomApi.studentRegister({ name, username: identifier, password });
          setAuth('student', res.token, res.student);
          setRevealCode(res.recoveryCode);
          setView('recovery-reveal');
        }
      }
    } catch (err) {
      setError(err instanceof ClassroomApiError ? err.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  }

  async function submitRecovery() {
    setSubmitting(true);
    setError(null);
    try {
      const path = role === 'teacher' ? '/api/auth/teacher/reset-with-recovery-code' : '/api/auth/student/reset-with-recovery-code';
      const res = await classroomApi.post<{
        token: string;
        recoveryCode: string;
        teacher?: ClassroomProfile;
        student?: ClassroomProfile;
      }>(path, { ...classroomLoginField(identifier), recoveryCode: recoveryCodeInput.trim(), newPassword });
      const profile = role === 'teacher' ? res.teacher! : res.student!;
      setAuth(role, res.token, profile);
      setRevealCode(res.recoveryCode);
      setView('recovery-reveal');
    } catch (err) {
      setError(err instanceof ClassroomApiError ? err.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  }

  async function finishTemporaryPassword() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await classroomApi.finishTemporaryPassword(identifier, password, newPassword);
      setAuth('student', res.token, res.student);
      setPassword('');
      setNewPassword('');
      setRevealCode(res.recoveryCode);
      setView('recovery-reveal');
    } catch (err) {
      setError(err instanceof ClassroomApiError ? err.message : 'Could not set your password.');
    } finally {
      setSubmitting(false);
    }
  }

  if (view === 'temporary-password') {
    return (
      <div className="max-w-xl mx-auto px-4 py-10">
        <h1 className="text-3xl font-bold text-primary">Choose your password</h1>
        <form className="card p-5 mt-5 space-y-3" onSubmit={event => {
          event.preventDefault();
          if (!submitting && newPassword.length >= 8) void finishTemporaryPassword();
        }}>
          <p className="text-sm text-secondary">Set a new password for <strong>{identifier}</strong> to finish signing in.</p>
          <label className="block text-sm" htmlFor="classroom-new-password">New password</label>
          <input id="classroom-new-password" value={newPassword} onChange={event => setNewPassword(event.target.value)}
            type="password" autoComplete="new-password" minLength={8} required autoFocus className="ios-input py-2.5 text-sm" />
          <p className="text-xs text-muted">Use at least 8 characters.</p>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Button type="submit" disabled={submitting || newPassword.length < 8} className="w-full">
            <KeyRound size={16} /> {submitting ? 'Saving…' : 'Set password'}
          </Button>
          <button type="button" className="text-sm text-muted hover:underline" onClick={() => {
            setPassword('');
            setNewPassword('');
            setError(null);
            setView('form');
          }}>Back to log in</button>
        </form>
      </div>
    );
  }

  if (view === 'recovery-reveal') {
    return (
      <div className="max-w-xl mx-auto px-4 py-10">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-primary mb-1">Almost there</h1>
          <p className="text-secondary text-sm font-display italic">One thing before you go in.</p>
        </div>
        <RecoveryCodeReveal
          code={revealCode}
          identifier={identifier}
          backendUrl={backendUrl}
          onDone={() => navigate('/classes')}
          doneLabel="I've saved it — Continue"
        />
      </div>
    );
  }

  if (view === 'forgot-password') {
    return (
      <div className="max-w-xl mx-auto px-4 py-10">
        <div>
          <h1 className="text-3xl font-bold text-primary mb-1">Reset Password</h1>
          <p className="text-secondary text-sm font-display italic truncate">{backendUrl}</p>
        </div>
        <div
          className="card p-5 mt-6 space-y-3"
        >
          <p className="text-xs text-muted">
            Use the recovery code you saved when you created your account.
          </p>
          <input
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="Username or email"
            aria-label="Username or email"
            autoComplete="username"
            autoCapitalize="none"
            className="ios-input py-2.5 text-sm"
          />
          <input
            value={recoveryCodeInput}
            onChange={(e) => setRecoveryCodeInput(e.target.value)}
            placeholder="Recovery code"
            className="ios-input py-2.5 text-sm font-mono"
          />
          <input
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password"
            type="password"
            className="ios-input py-2.5 text-sm"
          />
          {error && (
            <p className="text-xs" style={{ color: 'var(--danger)' }}>
              {error}
            </p>
          )}
          <Button
            onClick={submitRecovery}
            disabled={submitting || !identifier.trim() || !recoveryCodeInput.trim() || !newPassword.trim()}
            className="w-full"
          >
            <KeyRound size={16} /> Reset Password
          </Button>
          <button
            onClick={() => { setView('form'); setError(null); }}
            className="text-xs text-muted hover:underline cursor-pointer"
            style={{ background: 'transparent', border: 'none' }}
          >
            Back to log in
          </button>
          <p className="text-xs text-muted">
            {role === 'student'
              ? "Lost your recovery code too? Ask your teacher to reset your password from the class roster."
              : "Lost your recovery code too? See the server's README for the recovery script (needs access to the machine it runs on)."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-10">
      <div>
        <h1 className="text-3xl font-bold text-primary mb-1">Sign In</h1>
        <p className="text-secondary text-sm font-display italic truncate">{backendUrl}</p>
      </div>

      <div
        className="card p-5 mt-6 space-y-5"
      >
        <div className="seg-control">
          {(['student', 'teacher'] as Role[]).map((r) => (
            <button
              key={r}
              onClick={() => setRole(r)}
              aria-pressed={role === r}
              className="seg-item"
              style={{ position: 'relative' }}
            >
              {role === r && (
                <motion.span
                  layoutId="classroom-role-seg"
                  className="absolute inset-0 rounded-[10px]"
                  style={{ backgroundColor: 'var(--bg-card)', boxShadow: 'var(--shadow-1)', zIndex: 0 }}
                  transition={NO_OVERSHOOT_SPRING}
                />
              )}
              <span style={{ position: 'relative', zIndex: 1 }}>
                {r === 'student' ? "I'm a Student" : "I'm the Teacher"}
              </span>
            </button>
          ))}
        </div>

        <div className="flex gap-4 text-sm">
          <button
            onClick={() => setMode('login')}
            className="cursor-pointer font-semibold"
            style={{
              background: 'transparent',
              border: 'none',
              color: mode === 'login' ? 'var(--accent)' : 'var(--text-muted)',
            }}
          >
            Log In
          </button>
          <button
            onClick={() => setMode('register')}
            className="cursor-pointer font-semibold"
            style={{
              background: 'transparent',
              border: 'none',
              color: mode === 'register' ? 'var(--accent)' : 'var(--text-muted)',
            }}
          >
            Sign Up
          </button>
        </div>

        {role === 'student' && (
          <div style={{ borderRadius: 'var(--radius-sm)', border: '1px solid var(--hairline)', overflow: 'hidden' }}>
            <button
              onClick={() => setPrivacyOpen((v) => !v)}
              className="w-full p-3 flex items-center justify-between text-left cursor-pointer"
              style={{ background: 'var(--bg-inset)', border: 'none' }}
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-primary">
                <ShieldQuestion size={15} style={{ color: 'var(--accent)' }} />
                What data do I share?
              </span>
              {privacyOpen ? (
                <ChevronUp size={14} style={{ color: 'var(--text-muted)' }} />
              ) : (
                <ChevronDown size={14} style={{ color: 'var(--text-muted)' }} />
              )}
            </button>
            <AnimatePresence>
              {privacyOpen && (
                <motion.div
                  {...COLLAPSE}
                  className="overflow-hidden"
                >
                  <div className="p-4" style={{ backgroundColor: 'var(--bg-card)' }}>
                    <ClassroomPrivacyNotice />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        <div className="space-y-3">
          {mode === 'register' && (
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name"
              className="ios-input py-2.5 text-sm"
            />
          )}
          <input
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder={mode === 'register' ? 'Username' : 'Username or email'}
            aria-label={mode === 'register' ? 'Username' : 'Username or email'}
            autoComplete="username"
            autoCapitalize="none"
            className="ios-input py-2.5 text-sm"
          />
          {mode === 'register' && <p className="text-xs text-muted">Use 3–32 letters, numbers, dots, hyphens or underscores.</p>}
          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            type="password"
            className="ios-input py-2.5 text-sm"
          />
          {mode === 'register' && role === 'teacher' && (
            <input
              value={signupCode}
              onChange={(e) => setSignupCode(e.target.value)}
              placeholder="Invite code (only needed after the first teacher)"
              className="ios-input py-2.5 text-sm"
            />
          )}
        </div>

        {mode === 'login' && (
          <button
            onClick={() => { setView('forgot-password'); setError(null); }}
            className="text-xs text-muted hover:underline cursor-pointer -mt-2"
            style={{ background: 'transparent', border: 'none' }}
          >
            Forgot password?
          </button>
        )}

        {error && (
          <p className="text-xs" style={{ color: 'var(--danger)' }}>
            {error}
          </p>
        )}

        <Button
          onClick={submit}
          disabled={submitting || !identifier.trim() || !password.trim() || (mode === 'register' && !name.trim())}
          className="w-full"
        >
          <LogIn size={16} /> {mode === 'login' ? 'Log In' : 'Create Account'}
        </Button>
      </div>
    </div>
  );
}
