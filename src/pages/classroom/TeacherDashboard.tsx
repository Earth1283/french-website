import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { COLLAPSE } from '../../utils/motion';
import { Plus, Users, LogOut, ChevronRight, ChevronDown, BookOpen, Archive, KeyRound, Library, UserPlus } from 'lucide-react';
import { useClassroomStore } from '../../stores/classroomStore';
import { classroomApi, ClassroomApiError } from '../../services/classroom';
import { Button } from '../../components/ui/Button';
import type { ClassInfo } from '../../types/classroom';

function ClassRow({ cls }: { cls: ClassInfo }) {
  return (
    <div>
      <Link to={`/classes/${cls.id}`} className="card p-4 flex items-center justify-between no-underline ios-press">
        <div className="flex items-center gap-3">
          <span
            className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: cls.archived_at ? 'var(--bg-inset)' : 'var(--accent-tint)' }}
          >
            <Users size={16} style={{ color: cls.archived_at ? 'var(--text-muted)' : 'var(--accent)' }} />
          </span>
          <div>
            <p className="text-sm font-semibold text-primary">{cls.name}</p>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xs text-muted font-mono">{cls.join_code}</span>
              {cls.role === 'co_teacher' && (
                <span className="chip text-[11px] py-0 px-2">Co-teacher</span>
              )}
            </div>
          </div>
        </div>
        <ChevronRight size={16} style={{ color: 'var(--text-muted)' }} />
      </Link>
    </div>
  );
}

export function TeacherDashboard() {
  const { profile, disconnect } = useClassroomStore();
  const [classes, setClasses] = useState<ClassInfo[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  async function load() {
    const res = await classroomApi.get<{ classes: ClassInfo[] }>('/api/teacher/classes');
    setClasses(res.classes);
  }

  useEffect(() => {
    load().catch(() => setError('Could not load your classes.'));
  }, []);

  async function createClass() {
    if (!nameDraft.trim()) return;
    setCreating(true);
    setError(null);
    try {
      await classroomApi.post('/api/teacher/classes', { name: nameDraft.trim() });
      setNameDraft('');
      await load();
    } catch {
      setError('Could not create the class.');
    } finally {
      setCreating(false);
    }
  }

  async function joinAsCoTeacher() {
    if (!inviteCode.trim()) return;
    setJoining(true);
    setJoinError(null);
    try {
      await classroomApi.post('/api/teacher/classes/join', { inviteCode: inviteCode.trim() });
      setInviteCode('');
      setJoinOpen(false);
      await load();
    } catch (err) {
      setJoinError(err instanceof ClassroomApiError ? err.message : 'Could not join that class.');
    } finally {
      setJoining(false);
    }
  }

  const active = classes?.filter((c) => !c.archived_at) ?? [];
  const archived = classes?.filter((c) => c.archived_at) ?? [];

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold text-primary mb-1">Your Classes</h1>
          <p className="text-secondary text-sm">{profile?.name}</p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <Link
            to="/classes/content"
            className="text-xs text-muted hover:underline flex items-center gap-1 no-underline"
          >
            <BookOpen size={12} /> Content library
          </Link>
          <Link to="/classes/bank" className="text-xs text-muted hover:underline flex items-center gap-1 no-underline">
            <Library size={12} /> Question bank
          </Link>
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

      <div className="card p-4">
        <div className="flex gap-2">
          <input
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && createClass()}
            placeholder="New class name, e.g. Period 1"
            className="ios-input py-2 text-sm flex-1"
          />
          <Button onClick={createClass} disabled={creating || !nameDraft.trim()}>
            <Plus size={15} /> Create
          </Button>
        </div>
        {error && (
          <p className="text-xs mt-2" style={{ color: 'var(--danger)' }}>
            {error}
          </p>
        )}
      </div>

      <div>
        {!joinOpen ? (
          <button
            onClick={() => setJoinOpen(true)}
            className="text-xs text-muted hover:underline cursor-pointer flex items-center gap-1"
            style={{ background: 'transparent', border: 'none' }}
          >
            <UserPlus size={12} /> Join a co-taught class with an invite code
          </button>
        ) : (
          <div className="card p-4 space-y-2">
            <p className="text-xs font-semibold text-muted uppercase tracking-wider">Co-teacher invite code</p>
            <div className="flex gap-2">
              <input
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') joinAsCoTeacher();
                  if (e.key === 'Escape') {
                    setJoinOpen(false);
                    setJoinError(null);
                  }
                }}
                placeholder="e.g. AB12-CD34"
                className="ios-input py-2 text-sm font-mono flex-1"
              />
              <Button size="sm" onClick={joinAsCoTeacher} disabled={joining || !inviteCode.trim()}>
                Join
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setJoinOpen(false);
                  setJoinError(null);
                }}
              >
                Cancel
              </Button>
            </div>
            {joinError && (
              <p className="text-xs" style={{ color: 'var(--danger)' }}>
                {joinError}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2.5">
        {classes === null && <p className="text-sm text-muted text-center py-8">Loading…</p>}
        {classes?.length === 0 && (
          <p className="text-sm text-muted text-center py-8">No classes yet — create your first one above.</p>
        )}
        {active.map(cls => (
          <ClassRow key={cls.id} cls={cls} />
        ))}
      </div>

      {archived.length > 0 && (
        <div>
          <button
            onClick={() => setShowArchived((v) => !v)}
            className="text-xs text-muted hover:underline cursor-pointer flex items-center gap-1"
            style={{ background: 'transparent', border: 'none' }}
          >
            <Archive size={12} />
            {showArchived ? 'Hide' : 'Show'} {archived.length} archived {archived.length === 1 ? 'class' : 'classes'}
            <ChevronDown size={12} style={{ transform: showArchived ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
          </button>
          <AnimatePresence>
            {showArchived && (
              <motion.div
                {...COLLAPSE}
                className="overflow-hidden"
              >
                <div className="space-y-2.5 pt-2.5">
                  {archived.map(cls => (
                    <ClassRow key={cls.id} cls={cls} />
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
