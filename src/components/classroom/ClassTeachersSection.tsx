import { useState } from 'react';
import { Check, Copy, LogOut, RefreshCw, ShieldOff, UserMinus, UserPlus } from 'lucide-react';
import { classroomApi, ClassroomApiError, classroomLoginField } from '../../services/classroom';
import { Button } from '../ui/Button';
import type { ClassTeacher } from '../../types/classroom';

interface ClassTeachersSectionProps {
  classId: string;
  isOwner: boolean;
  inviteCode: string | null;
  teachers: ClassTeacher[];
  onChanged: () => Promise<void>;
  onLeft: () => void;
}

export function ClassTeachersSection({
  classId,
  isOwner,
  inviteCode,
  teachers,
  onChanged,
  onLeft,
}: ClassTeachersSectionProps) {
  const [identifier, setIdentifier] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busyCode, setBusyCode] = useState(false);

  async function addTeacher() {
    if (!identifier.trim()) return;
    setAdding(true);
    setError(null);
    try {
      await classroomApi.post(`/api/teacher/classes/${classId}/teachers`, classroomLoginField(identifier));
      setIdentifier('');
      await onChanged();
    } catch (err) {
      setError(err instanceof ClassroomApiError ? err.message : 'Could not add co-teacher.');
    } finally {
      setAdding(false);
    }
  }

  async function removeTeacher(teacherId: string) {
    await classroomApi.del(`/api/teacher/classes/${classId}/teachers/${teacherId}`);
    setRemovingId(null);
    await onChanged();
  }

  async function rotateInviteCode() {
    setBusyCode(true);
    try {
      await classroomApi.post(`/api/teacher/classes/${classId}/teacher-invite-code`);
      await onChanged();
    } finally {
      setBusyCode(false);
    }
  }

  async function revokeInviteCode() {
    setBusyCode(true);
    try {
      await classroomApi.del(`/api/teacher/classes/${classId}/teacher-invite-code`);
      await onChanged();
    } finally {
      setBusyCode(false);
    }
  }

  async function copyInviteCode() {
    if (!inviteCode) return;
    await navigator.clipboard.writeText(inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function leaveClass() {
    await classroomApi.post(`/api/teacher/classes/${classId}/leave`);
    onLeft();
  }

  return (
    <section>
      <div className="section-label">Teachers</div>
      <div className="inset-group">
        {teachers.map((t) => (
          <div key={t.id} className="inset-divider">
            <div className="inset-row justify-between gap-3" style={{ borderTop: 'none' }}>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-primary truncate">{t.name}</p>
                <p className="text-xs text-muted truncate">{t.username ?? t.email}</p>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className="chip text-[11px] py-0.5 px-2">
                  {t.role === 'owner' ? 'Owner' : 'Co-teacher'}
                </span>
                {isOwner && t.role === 'co_teacher' && (
                  removingId === t.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => removeTeacher(t.id)}
                        className="chip cursor-pointer"
                        style={{ border: 'none', color: 'var(--danger)' }}
                      >
                        Remove
                      </button>
                      <button
                        onClick={() => setRemovingId(null)}
                        className="text-xs text-muted hover:underline cursor-pointer"
                        style={{ background: 'transparent', border: 'none' }}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setRemovingId(t.id)}
                      aria-label={`Remove ${t.name}`}
                      className="p-1.5 rounded-full cursor-pointer"
                      style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)' }}
                    >
                      <UserMinus size={14} />
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        ))}

        {isOwner ? (
          <div className="p-4 inset-divider space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted uppercase tracking-wider">Add co-teacher</p>
              <div className="flex gap-2">
                <input
                  aria-label="Co-teacher username or email"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addTeacher()}
                  placeholder="Username or email"
                  className="ios-input py-1.5 text-sm flex-1"
                />
                <Button size="sm" onClick={addTeacher} disabled={adding || !identifier.trim()}>
                  <UserPlus size={13} /> Add
                </Button>
              </div>
              {error && (
                <p className="text-xs" style={{ color: 'var(--danger)' }}>
                  {error}
                </p>
              )}
            </div>

            <div className="pt-2 space-y-2" style={{ borderTop: '1px solid var(--hairline)' }}>
              <p className="text-xs font-semibold text-muted uppercase tracking-wider">Co-teacher invite code</p>
              {inviteCode ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="flex-1 text-center text-base font-mono font-bold tracking-widest py-2"
                      style={{
                        backgroundColor: 'var(--bg-inset)',
                        borderRadius: 'var(--radius-sm)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {inviteCode}
                    </span>
                    <Button variant="tinted" size="sm" onClick={copyInviteCode}>
                      {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <button
                      onClick={rotateInviteCode}
                      disabled={busyCode}
                      className="text-xs text-muted hover:underline cursor-pointer flex items-center gap-1"
                      style={{ background: 'transparent', border: 'none' }}
                    >
                      <RefreshCw size={11} /> Rotate code
                    </button>
                    <button
                      onClick={revokeInviteCode}
                      disabled={busyCode}
                      className="text-xs text-muted hover:underline cursor-pointer flex items-center gap-1"
                      style={{ background: 'transparent', border: 'none' }}
                    >
                      <ShieldOff size={11} /> Disable invite code
                    </button>
                  </div>
                </div>
              ) : (
                <Button variant="secondary" size="sm" onClick={rotateInviteCode} disabled={busyCode}>
                  <RefreshCw size={13} /> Generate co-teacher invite code
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="p-4 inset-divider">
            {!confirmLeave ? (
              <button
                onClick={() => setConfirmLeave(true)}
                className="text-xs text-muted hover:underline cursor-pointer flex items-center gap-1"
                style={{ background: 'transparent', border: 'none' }}
              >
                <LogOut size={11} /> Leave this class
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <p className="text-xs text-primary flex-1">
                  Leave this class? You will lose access to its roster, gradebook, and shared assignments.
                </p>
                <button
                  onClick={leaveClass}
                  className="chip cursor-pointer flex-shrink-0"
                  style={{ border: 'none', color: 'var(--danger)' }}
                >
                  Leave
                </button>
                <button
                  onClick={() => setConfirmLeave(false)}
                  className="text-xs text-muted hover:underline cursor-pointer flex-shrink-0"
                  style={{ background: 'transparent', border: 'none' }}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
