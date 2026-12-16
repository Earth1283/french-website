import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LogOut, UserPlus, CheckCircle2, Circle, ChevronRight, ShieldQuestion, KeyRound, DoorOpen } from 'lucide-react';
import { useClassroomStore } from '../../stores/classroomStore';
import { classroomApi, ClassroomApiError } from '../../services/classroom';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { ClassroomPrivacyNotice } from '../../components/classroom/ClassroomPrivacyNotice';
import { AnnouncementFeed } from '../../components/classroom/AnnouncementFeed';
import { describeAttemptsLeft } from '../../utils/classroomAttention';
import { describeDue, isOverdue } from '../../utils/classroomDates';
import type { AnnouncementInfo, AssignmentInfo, ClassInfo } from '../../types/classroom';

interface ClassWithAssignments extends ClassInfo {
  assignments: AssignmentInfo[];
  announcements: AnnouncementInfo[];
}

function sortByDeadline(assignments: AssignmentInfo[]): AssignmentInfo[] {
  const pendingFirst = (a: AssignmentInfo) => (a.completed ? 1 : 0);
  const dueTime = (a: AssignmentInfo) => (a.due_at ? new Date(a.due_at).getTime() : Infinity);
  return [...assignments].sort((a, b) => pendingFirst(a) - pendingFirst(b) || dueTime(a) - dueTime(b));
}

export function StudentHome() {
  const { profile, disconnect, backendUrl } = useClassroomStore();
  const [classes, setClasses] = useState<ClassWithAssignments[] | null>(null);
  const [joinCode, setJoinCode] = useState(sessionStorage.getItem('join:'+backendUrl)||'');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  async function load() {
    const res = await classroomApi.get<{ classes: ClassInfo[] }>('/api/student/classes');
    const withAssignments = await Promise.all(
      res.classes.map(async (c) => {
        const [assignmentsRes, announcementsRes] = await Promise.all([
          classroomApi.get<{ assignments: AssignmentInfo[] }>(`/api/student/classes/${c.id}/assignments`),
          classroomApi.get<{ announcements: AnnouncementInfo[] }>(`/api/student/classes/${c.id}/announcements`),
        ]);
        return { ...c, assignments: sortByDeadline(assignmentsRes.assignments), announcements: announcementsRes.announcements };
      })
    );
    setClasses(withAssignments);
  }

  async function leaveClass(cls: ClassInfo) {
    const confirmed = window.confirm(`Leave ${cls.name}? Your results in this class will be deleted.`);
    if (!confirmed) return;
    await classroomApi.del(`/api/student/classes/${cls.id}`);
    await load();
  }

  useEffect(() => {
    load().catch(() => setError('Could not load your classes.'));
  }, []);

  async function join() {
    if (!joinCode.trim()) return;
    setJoining(true);
    setError(null);
    try {
      await classroomApi.post('/api/student/enroll', { joinCode: joinCode.trim().toUpperCase() });
      sessionStorage.removeItem('join:'+backendUrl);setJoinCode('');
      await load();
    } catch (err) {
      setError(err instanceof ClassroomApiError ? err.message : 'Could not join that class.');
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold text-primary mb-1">My Classes</h1>
          <p className="text-secondary text-sm">{profile?.name}</p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <button
            onClick={() => setPrivacyOpen(true)}
            className="text-xs text-muted hover:underline cursor-pointer flex items-center gap-1"
            style={{ background: 'transparent', border: 'none' }}
          >
            <ShieldQuestion size={12} /> What does my teacher see?
          </button>
          <Link to="/classes/account" className="text-xs text-muted hover:underline flex items-center gap-1 no-underline">
            <KeyRound size={12} /> Account
          </Link>
          <button
            onClick={disconnect}
            className="text-xs text-muted hover:underline cursor-pointer flex items-center gap-1"
            style={{ background: 'transparent', border: 'none' }}
          >
            <LogOut size={12} /> Log out
          </button>
        </div>
      </div>

      <Modal open={privacyOpen} onClose={() => setPrivacyOpen(false)} title="Your Data">
        <ClassroomPrivacyNotice />
      </Modal>

      <div className="card p-4">
        <div className="flex gap-2">
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && join()}
            placeholder="Join code, e.g. GEZ6-4F4T"
            className="ios-input py-2 text-sm flex-1 font-mono uppercase"
          />
          <Button onClick={join} disabled={joining || !joinCode.trim()}>
            <UserPlus size={15} /> Join
          </Button>
        </div>
        {error && (
          <p className="text-xs mt-2" style={{ color: 'var(--danger)' }}>
            {error}
          </p>
        )}
      </div>

      {classes === null && <p className="text-sm text-muted text-center py-8">Loading…</p>}
      {classes?.length === 0 && (
        <p className="text-sm text-muted text-center py-8">Not enrolled in any classes yet — join one above.</p>
      )}

      {classes?.map(cls => (
        <section key={cls.id}>
          <Link className="textLink" to={"/workspace/course/"+cls.id}>{cls.name} · Open class</Link>
          <AnnouncementFeed announcements={cls.announcements} />
          <div className="inset-group" style={{ marginTop: cls.announcements.length ? '0.75rem' : undefined }}>
            {cls.assignments.length === 0 && <p className="p-4 text-sm text-muted">Nothing assigned yet.</p>}
            {cls.assignments.map((a) => (
              <Link
                key={a.id}
                to={`/classes/assignment/${a.id}`}
                className="inset-row justify-between no-underline"
              >
                <div className="flex items-center gap-2.5">
                  {a.completed ? (
                    <CheckCircle2 size={16} style={{ color: 'var(--success)' }} />
                  ) : (
                    <Circle size={16} style={{ color: 'var(--text-muted)' }} />
                  )}
                  <div>
                    <p className="text-sm font-semibold text-primary">{a.title}</p>
                    <p className="text-xs text-muted capitalize">
                      {a.kind}
                      {a.completed
                        ? a.score !== null && a.score !== undefined
                          ? ` · ${a.score}%`
                          : a.kind === 'writing' ? ' · awaiting review' : ' · done'
                        : ''}
                      {!a.completed && a.due_at && (
                        <span style={{ color: isOverdue(a.due_at) ? 'var(--danger)' : undefined }}>
                          {` · ${describeDue(a.due_at)}`}
                        </span>
                      )}
                      {a.closed
                        ? ' · closed'
                        : describeAttemptsLeft(a.attemptsLeft) && ` · ${describeAttemptsLeft(a.attemptsLeft)}`}
                    </p>
                  </div>
                </div>
                <ChevronRight size={15} style={{ color: 'var(--text-muted)' }} />
              </Link>
            ))}
          </div>
          <button
            onClick={() => leaveClass(cls)}
            className="text-xs text-muted hover:underline cursor-pointer flex items-center gap-1 mt-2"
            style={{ background: 'transparent', border: 'none' }}
          >
            <DoorOpen size={11} /> Leave this class
          </button>
        </section>
      ))}
    </div>
  );
}
