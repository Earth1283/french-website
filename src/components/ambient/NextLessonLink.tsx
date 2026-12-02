import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import { useLearningPath } from '../../hooks/useLearningPath';
import { TAP_TRANSITION } from '../../utils/motion';

export default function NextLessonLink({ started }: { started: boolean }) {
  const next = useLearningPath().path.steps[0];
  if (!next) return null;

  return (
    <motion.div whileTap={{ scale: 0.97 }} transition={TAP_TRANSITION} className="w-full max-w-sm">
      <Link
        to={`/unit/${next.unit.slug}/lesson/${next.lesson.id}`}
        className="no-underline flex items-center justify-between gap-3 rounded-2xl border border-white/20 bg-white/15 px-4 py-3 backdrop-blur-xl transition-colors hover:bg-white/25"
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-white/20 text-xl">
            {next.unit.emoji}
          </span>
          <span className="min-w-0 text-left">
            <span className="block text-[0.62rem] font-semibold uppercase tracking-wider text-white/55">
              {started ? 'Continue' : 'Start learning'}
            </span>
            <span className="block truncate text-sm font-semibold text-white">{next.lesson.title}</span>
          </span>
        </span>
        <ChevronRight size={18} className="flex-shrink-0 text-white/80" />
      </Link>
    </motion.div>
  );
}
