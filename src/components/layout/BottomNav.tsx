import { Link, useLocation } from 'react-router-dom';
import { Home, BookOpen, MessageSquare, User, Gauge, GraduationCap, Library } from 'lucide-react';
import { motion } from 'framer-motion';
import { TAP_TRANSITION, NO_OVERSHOOT_SPRING } from '../../utils/motion';
import { useProgressStore } from '../../stores/progressStore';
import { useClassroomStore } from '../../stores/classroomStore';
import { isNavActive } from '../../utils/navMatch';

const LEARNER_NAV_ITEMS = [
  { to: '/learn', icon: Home, label: 'Home' },
  { to: '/phrasebook', icon: BookOpen, label: 'Phrases' },
  { to: '/converse', icon: MessageSquare, label: 'Converse' },
  { to: '/test', icon: Gauge, label: 'Test' },
  { to: '/classes', icon: GraduationCap, label: 'Classes' },
  { to: '/profile', icon: User, label: 'Profile' },
];

const TEACHER_NAV_ITEMS = [
  { to: '/classes', icon: GraduationCap, label: 'Classes' },
  { to: '/classes/content', icon: BookOpen, label: 'Content' },
  { to: '/classes/bank', icon: Library, label: 'Bank' },
  { to: '/learn', icon: Home, label: 'Learn' },
];

export function BottomNav() {
  const { pathname } = useLocation();
  const reducedGpu = useProgressStore(s => s.reducedGpu);
  const isTeacher = useClassroomStore(s => s.role === 'teacher' && !!s.token);
  const navItems = isTeacher ? TEACHER_NAV_ITEMS : LEARNER_NAV_ITEMS;

  // Flat translucent bar — fallback when the user opts out of the liquid glass nav
  if (reducedGpu) {
    return (
      <nav
        className="sm:hidden fixed bottom-0 left-0 right-0 z-40"
        style={{
          paddingBottom: 'env(safe-area-inset-bottom)',
          borderTop: '0.5px solid var(--hairline)',
          backgroundColor: 'var(--bg-card)',
        }}
      >
        <div className="flex items-center justify-around h-16">
          {navItems.map(({ to, icon: Icon, label }) => {
            const active = isNavActive(pathname, to, { isTeacher });
            return (
              <Link
                key={to}
                to={to}
                className="flex flex-col items-center justify-center gap-0.5 flex-1 h-full no-underline transition-colors relative"
                style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
              >
                <Icon size={22} strokeWidth={active ? 2.2 : 1.8} />
                <span className="text-xs font-medium">{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    );
  }

  // Default: iOS-style floating liquid-glass pill
  return (
    <div
      className="sm:hidden fixed left-0 right-0 z-40 flex justify-center pointer-events-none"
      style={{ bottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
    >
      <nav
        className="pointer-events-auto flex bottom-nav-pill max-w-[calc(100vw-1rem)]"
        style={{
          borderRadius: '9999px',
          backgroundColor: 'var(--glass-card)',
          border: '0.5px solid var(--glass-border)',
          boxShadow: 'var(--shadow-3), inset 0 0.5px 0 var(--glass-highlight)',
          padding: '0.35rem',
          gap: '0.125rem',
        }}
      >
        {navItems.map(({ to, icon: Icon, label }) => {
          const active = isNavActive(pathname, to, { isTeacher });
          return (
            <motion.div key={to} whileTap={{ scale: 0.97 }} transition={TAP_TRANSITION}>
              <Link
                to={to}
                aria-label={label}
                className="no-underline relative flex flex-col items-center justify-center gap-0.5 isolate"
                style={{
                  borderRadius: '9999px',
                  padding: '0.35rem 0.5rem',
                  minWidth: '2.75rem',
                  minHeight: '2.75rem',
                  color: active ? 'var(--accent)' : 'var(--text-muted)',
                  transition: 'color 0.18s',
                }}
              >
                {active && (
                  <motion.span
                    layoutId="bottom-nav-bubble"
                    layoutDependency={to}
                    className="absolute inset-0 rounded-full"
                    style={{ backgroundColor: 'var(--accent-tint)', zIndex: 0 }}
                    transition={NO_OVERSHOOT_SPRING}
                  />
                )}
                <span className="relative flex" style={{ zIndex: 10 }}>
                  <Icon size={20} strokeWidth={active ? 2.2 : 1.5} />
                </span>
                <span
                  className="relative text-[10px] font-semibold leading-none"
                  style={{ zIndex: 10 }}
                >
                  {label}
                </span>
              </Link>
            </motion.div>
          );
        })}
      </nav>
    </div>
  );
}
