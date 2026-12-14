import { Link, useLocation } from 'react-router-dom';
import { KeyRound, LogOut } from 'lucide-react';
import { useClassroomStore } from '../../stores/classroomStore';
import { isNavActive } from '../../utils/navMatch';

export function TeacherClassroomBar() {
  const { role, token, profile, disconnect } = useClassroomStore();
  const { pathname } = useLocation();

  if (
    role !== 'teacher' ||
    !token ||
    !pathname.startsWith('/classes') ||
    pathname === '/classes/connect' ||
    pathname === '/classes/auth'
  ) {
    return null;
  }

  const accountActive = isNavActive(pathname, '/classes/account', { isTeacher: true });

  return (
    <div className="max-w-2xl mx-auto px-4 pt-4 -mb-3 flex items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2 min-w-0">
        <span
          className="px-2 py-0.5 rounded-full font-semibold flex-shrink-0"
          style={{ backgroundColor: 'var(--accent-tint)', color: 'var(--accent)' }}
        >
          Teacher
        </span>
        {profile?.name && <span className="text-secondary truncate">{profile.name}</span>}
      </div>
      <div className="flex items-center gap-3 flex-shrink-0">
        <Link
          to="/classes/account"
          className="hover:underline flex items-center gap-1 no-underline"
          style={{ color: accountActive ? 'var(--accent)' : 'var(--text-muted)' }}
        >
          <KeyRound size={12} /> Account
        </Link>
        <button
          type="button"
          onClick={disconnect}
          className="text-muted hover:underline cursor-pointer flex items-center gap-1"
          style={{ background: 'transparent', border: 'none' }}
        >
          <LogOut size={12} /> Log out
        </button>
      </div>
    </div>
  );
}
