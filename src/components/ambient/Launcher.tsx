import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { TAP_TRANSITION } from '../../utils/motion';
import { Timer, BookOpen, MessageSquare, Play, ArrowRight, GraduationCap } from 'lucide-react';
import { useProgressStore } from '../../stores/progressStore';

const NextLessonLink = lazy(() => import('./NextLessonLink'));

/** Frosted-glass pill styling for actions floating over the photo. */
const glassPill =
  'no-underline pointer-events-auto flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-white/90 ' +
  'border border-white/20 bg-white/10 backdrop-blur-md transition-colors hover:bg-white/20';

export function Launcher() {
  const { completedLessons, daysPracticed, xp } = useProgressStore();
  const started = completedLessons.length > 0;

  return (
    <div className="flex flex-col items-center gap-4">
      {(daysPracticed > 0 || xp > 0) && (
        <div className="flex items-center gap-2 text-xs font-semibold text-white/85">
          {daysPracticed > 0 && (
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 backdrop-blur-md">
              {daysPracticed} day{daysPracticed !== 1 ? 's' : ''} practised
            </span>
          )}
          {xp > 0 && (
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 backdrop-blur-md">
              ⚡ {xp} XP
            </span>
          )}
        </div>
      )}

      <Suspense fallback={null}>
        <NextLessonLink started={started} />
      </Suspense>

      {/* Secondary launcher pills */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <motion.div whileTap={{ scale: 0.94 }} transition={TAP_TRANSITION}>
          <Link to="/focus" className={glassPill}>
            <Timer size={15} /> Focus
          </Link>
        </motion.div>
        <motion.div whileTap={{ scale: 0.94 }} transition={TAP_TRANSITION}>
          <Link to="/phrasebook" className={glassPill}>
            <BookOpen size={15} /> Phrasebook
          </Link>
        </motion.div>
        <motion.div whileTap={{ scale: 0.94 }} transition={TAP_TRANSITION}>
          <Link to="/converse" className={glassPill}>
            <MessageSquare size={15} /> Converse
          </Link>
        </motion.div>
        <motion.div whileTap={{ scale: 0.94 }} transition={TAP_TRANSITION}>
          <Link to="/classes" className={glassPill}>
            <GraduationCap size={15} /> Classes
          </Link>
        </motion.div>
        <motion.div whileTap={{ scale: 0.94 }} transition={TAP_TRANSITION}>
          <Link
            to="/learn"
            className="no-underline pointer-events-auto flex items-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-neutral-900 transition-transform hover:gap-2.5"
          >
            {started ? <ArrowRight size={15} /> : <Play size={15} />}
            Enter
          </Link>
        </motion.div>
      </div>
    </div>
  );
}
