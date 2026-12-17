import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { TAP_TRANSITION, REVEAL, FADE } from '../utils/motion';
import { BookOpen, Bookmark, RotateCcw, ChevronRight, Sparkles, Search, TrendingDown } from 'lucide-react';
import { UNITS } from '../data/units';
import { useProgressStore } from '../stores/progressStore';
import { UnitCard } from '../components/home/UnitCard';
import { OnboardingModal } from '../components/home/OnboardingModal';
import { A1Banner } from '../components/home/A1Banner';
import { ProgressBar } from '../components/layout/ProgressBar';
import { useHomeInsights } from '../hooks/useHomeInsights';
import { useLearningPath } from '../hooks/useLearningPath';
import { PathPanel } from '../components/home/PathPanel';
import { UpNextList } from '../components/home/UpNextList';
import { describeStep } from '../utils/learningPath';

function fuzzyMatch(query: string, target: string): boolean {
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  let qi = 0;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) qi++;
  }
  return qi === q.length;
}

export function Home() {
  const { completedLessons, onboardingDone, isUnit12Unlocked, bookmarkedLessons, srsData } = useProgressStore();
  const [searchQuery, setSearchQuery] = useState('');
  const { path, fixUps, profile } = useLearningPath();
  const preparingForExam = profile?.goals.includes('exam');
  const { units } = path;
  const visibleIds = new Set(units.flatMap(unit => unit.lessons.map(lesson => lesson.id)));
  const visibleCompleted = completedLessons.filter(id => visibleIds.has(id));
  const unit12Unlocked = isUnit12Unlocked();

  const totalLessons = visibleIds.size;
  const overallProgress = totalLessons > 0 ? Math.round((visibleCompleted.length / totalLessons) * 100) : 0;

  const { dueCount, nextReviewDate, bookmarkDetails } = useHomeInsights({
    completedLessons: visibleCompleted, srsData,
    bookmarkedLessons: bookmarkedLessons.filter(id => visibleIds.has(id)),
  });
  const testedOutUnitIds = new Set(path.testedOutUnitIds);

  const todoItems = path.steps.slice(0, 3).map(step => ({
    ...step,
    verb: step.unit.lessons.some(l => completedLessons.includes(l.id)) ? 'Finish' : 'Start',
    why: describeStep(step),
  }));

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <OnboardingModal open={!onboardingDone} />

      <div className="line mb-6">
        <div><h1 className="text-4xl mb-2">Learn French</h1>
        <p className="text-secondary">{units.length
          ? units.length + ' units' + (units === UNITS ? ' from first sounds to B2.' : ' for your level · ' + profile?.currentCefr)
          : 'Lessons go up to B2. No units are within one level of C2.'}</p></div>
        {totalLessons > 0 && (
          <div className="w-36 text-sm">{visibleCompleted.length} of {totalLessons} lessons<ProgressBar value={overallProgress} height={7}/></div>
        )}
      </div>
      {todoItems.length > 0 && onboardingDone && (
        <div
          className="card block overflow-hidden mb-6"
        >
          <UpNextList items={todoItems} />
        </div>
      )}

      {units.some(unit => unit.level === 'a1') && <A1Banner />}

      {onboardingDone && <PathPanel path={path} />}

      {/* Exam goal — point straight at all four skills */}
      {preparingForExam && (
        <Link to="/exam" className="no-underline block mb-4">
          <motion.div whileTap={{ scale: 0.98 }} transition={TAP_TRANSITION} className="card p-4 flex items-center gap-3">
            <BookOpen size={20}/>
            <div className="flex-1">
              <p className="text-sm font-semibold text-primary">DELF Prep</p>
              <p className="text-xs text-muted">Practice listening, reading, writing and speaking for the DELF.</p>
            </div>
            <ChevronRight size={16} className="text-muted" />
          </motion.div>
        </Link>
      )}

      {/* Review banner */}
      <AnimatePresence mode="wait">
        {dueCount > 0 ? (
          <motion.div key="due" {...REVEAL} className="mb-6">
            <Link to="/review" className="no-underline block">
              <motion.div
                whileTap={{ scale: 0.98 }}
                transition={TAP_TRANSITION}
                className="card card-lift p-4 flex items-center justify-between gap-3"
                style={{ backgroundColor: 'var(--accent-soft-bg)' }}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-[12px] flex items-center justify-center flex-shrink-0 text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <RotateCcw size={17} />
                  </div>
                  <div>
                    <p className="font-semibold text-sm text-primary">
                      {dueCount} card{dueCount !== 1 ? 's' : ''} due for review
                    </p>
                    <p className="text-xs text-muted">Spaced repetition — keep your French sharp</p>
                  </div>
                </div>
                <ChevronRight size={18} style={{ color: 'var(--accent)' }} className="flex-shrink-0" />
              </motion.div>
            </Link>
          </motion.div>
        ) : nextReviewDate ? (
          <motion.div key="caught-up" {...FADE} className="mb-6">
            <div className="card p-3 flex items-center gap-3 opacity-70">
              <RotateCcw size={14} className="text-muted flex-shrink-0" />
              <p className="text-xs text-muted">
                All caught up! Next review due{' '}
                <span className="font-semibold text-primary">
                  {new Date(nextReviewDate + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                </span>
              </p>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Weak spots recommendation */}
      {fixUps.length > 0 && (
        <div
          className="mb-6"
        >
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-3">
              <TrendingDown size={13} style={{ color: 'var(--accent)' }} />
              <h2 className="text-xs font-semibold text-muted uppercase tracking-wider">Needs more practice</h2>
            </div>
            <div className="space-y-2">
              {fixUps.map(({ unit, lesson, reason }) => (
                <Link
                  key={lesson.id}
                  to={`/unit/${unit.slug}/lesson/${lesson.id}`}
                  className="no-underline flex items-center gap-3 p-2.5 rounded-xl transition-colors hover:bg-[var(--bg-card-hover)]"
                  style={{ backgroundColor: 'var(--bg-inset)' }}
                >
                  <span
                    className="w-8 h-8 rounded-[10px] flex items-center justify-center text-base flex-shrink-0"
                    style={{ backgroundColor: `color-mix(in srgb, ${unit.color} 15%, transparent)` }}
                  >
                    {UNITS.findIndex(u => u.id === unit.id)+1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-primary truncate">{lesson.title}</p>
                    <p className="text-xs text-muted truncate">{reason}</p>
                  </div>
                  <ChevronRight size={14} className="text-muted flex-shrink-0" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Bookmarked lessons */}
      {bookmarkDetails.length > 0 && (
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-3">
            <Bookmark size={13} style={{ color: 'var(--accent)', fill: 'var(--accent)' }} />
            <h2 className="text-xs font-semibold text-muted uppercase tracking-wider">Saved for later</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {bookmarkDetails.map(({ unit, lesson }) => (
              <Link
                key={lesson.id}
                to={`/unit/${unit.slug}/lesson/${lesson.id}`}
                className="no-underline chip ios-press hover:bg-[var(--bg-card-hover)]"
              >
                <span>{UNITS.findIndex(u => u.id === unit.id)+1}</span>
                <span>{lesson.title}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {units.length > 0 && <>
      {/* Unit Search */}
      <div className="relative mb-6">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-muted)' }} />
        <input
          type="text"
          placeholder="Search units…"
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          className="ios-input w-full pl-9 pr-4"
        />
      </div>

      {/* Unit Grid — grouped by level, or flat filtered results */}
      {(() => {
        const unitWithMeta = units.map(unit => {
          const completedCount = unit.lessons.filter(l => completedLessons.includes(l.id)).length;
          const progress = Math.round((completedCount / unit.lessons.length) * 100);
          const isLocked = unit.id === 'slang' && !unit12Unlocked;
          return { unit, progress, isLocked };
        });

        if (searchQuery.trim()) {
          const results = unitWithMeta.filter(({ unit }) =>
            fuzzyMatch(searchQuery.trim(), unit.title + ' ' + unit.tagline)
          );
          return results.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {results.map(({ unit, progress, isLocked }) => (
                <UnitCard key={unit.id} unit={unit} progress={progress} isLocked={isLocked} testedOut={testedOutUnitIds.has(unit.id)} />
              ))}
            </div>
          ) : (
            <p className="text-center text-sm text-muted py-10">No units match "{searchQuery}"</p>
          );
        }

        const sections: Array<{ label: string; units: typeof unitWithMeta }> = [
          { label: 'Getting Started', units: unitWithMeta.filter(({ unit }) => unit.level === 'pre-a1') },
          { label: 'Core French', units: unitWithMeta.filter(({ unit }) => unit.level === 'a1') },
          { label: 'Going Further', units: unitWithMeta.filter(({ unit }) => unit.level === 'a1-a2') },
          { label: 'Bonus', units: unitWithMeta.filter(({ unit }) => unit.level === 'a2') },
          { label: profile?.currentCefr === 'B2' ? 'Connecting the Dots · B1' : 'Connecting the Dots · A2→B1', units: unitWithMeta.filter(({ unit }) => unit.level === 'a2-b1') },
          { label: 'Independent · B1', units: unitWithMeta.filter(({ unit }) => unit.level === 'b1') },
          { label: 'Confident · B2', units: unitWithMeta.filter(({ unit }) => unit.level === 'b2') },
        ];

        return (
          <div className="space-y-8">
            {sections.map(({ label, units }) =>
              units.length === 0 ? null : (
                <div key={label}>
                  <p className="section-label">{label}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {units.map(({ unit, progress, isLocked }) => (
                      <UnitCard key={unit.id} unit={unit} progress={progress} isLocked={isLocked} testedOut={testedOutUnitIds.has(unit.id)} />
                    ))}
                  </div>
                </div>
              )
            )}
          </div>
        );
      })()}

      <p
        className="text-center text-xs text-muted mt-10"
      >
        All units are skippable. No judgment. Learn what you need.
      </p>
      </>}
    </div>
  );
}
