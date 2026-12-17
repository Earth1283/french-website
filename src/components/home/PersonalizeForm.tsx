import { Clapperboard, GraduationCap, House, Plane, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../ui/Button';
import { useLearnerStore } from '../../stores/learnerStore';
import { useTestStore } from '../../stores/testStore';
import { todayString } from '../../utils/streak';
import { CefrSlider } from './CefrSlider';
import { CEFR_LEVELS, type CefrLevel, type LearnerGoal, type PriorLevel } from '../../types';

const GOAL_OPTIONS: Array<{ goal: LearnerGoal; icon: LucideIcon; label: string }> = [
  { goal: 'trip', icon: Plane, label: 'A trip' },
  { goal: 'moving', icon: House, label: 'Moving to France' },
  { goal: 'exam', icon: GraduationCap, label: 'A class or exam' },
  { goal: 'fun', icon: Clapperboard, label: 'Just for fun' },
];

const LEVEL_OPTIONS: Array<{ level: PriorLevel; label: string; desc: string }> = [
  { level: 'none', label: 'Total beginner', desc: 'Start from the first sound.' },
  { level: 'some', label: 'I know some French', desc: 'Pronunciation basics move to the back.' },
  { level: 'placed', label: 'Place me', desc: 'A quick adaptive test skips units you already know.' },
];

interface PersonalizeFormProps {
  onDone: () => void;
  cancelLabel: string;
}

export function PersonalizeForm({ onDone, cancelLabel }: PersonalizeFormProps) {
  const navigate = useNavigate();
  const saved = useLearnerStore(s => s.profile);
  const setProfile = useLearnerStore(s => s.setProfile);
  const hasTestResult = useTestStore(s => s.history.length > 0);

  const [goals, setGoals] = useState<LearnerGoal[]>(saved?.goals ?? []);
  const [targetDate, setTargetDate] = useState(saved?.targetDate ?? '');
  const [priorLevel, setPriorLevel] = useState<PriorLevel>(saved?.priorLevel ?? 'none');

  const exam = goals.includes('exam');
  const [current, setCurrent] = useState<CefrLevel>(saved?.currentCefr ?? 'A1');
  const [target, setTarget] = useState<CefrLevel>(saved?.targetCefr ?? 'B1');

  const toggleGoal = (goal: LearnerGoal) =>
    setGoals(gs => (gs.includes(goal) ? gs.filter(g => g !== goal) : [...gs, goal]));

  const save = () => {
    const level = exam && priorLevel !== 'placed' ? (current === 'A1' ? 'none' : 'some') : priorLevel;
    setProfile({
      goals, targetDate: targetDate || null, priorLevel: level,
      ...(exam && { currentCefr: current, targetCefr: target }),
    });
    onDone();
    if (priorLevel === 'placed' && !hasTestResult) navigate('/test');
  };

  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="text-sm font-semibold text-primary mb-2">What are you learning French for?</legend>
        <div className="grid grid-cols-2 gap-2">
          {GOAL_OPTIONS.map(({ goal, icon: Icon, label }) => {
            const selected = goals.includes(goal);
            return (
              <button
                key={goal}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleGoal(goal)}
                className="flex items-center gap-2 p-3 text-left text-sm font-medium cursor-pointer ios-press"
                style={{
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: selected ? 'var(--accent-tint)' : 'var(--bg-inset)',
                  color: selected ? 'var(--accent)' : 'var(--text-primary)',
                  border: `1px solid ${selected ? 'var(--accent)' : 'transparent'}`,
                }}
              >
                <Icon size={18} className="shrink-0" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted mt-1.5">Pick as many as apply.</p>
      </fieldset>

      {exam && (
        <fieldset>
          <legend className="text-sm font-semibold text-primary mb-2">Your CEFR levels</legend>
          <div className="space-y-3 p-3 rounded-[var(--radius-sm)] bg-[var(--bg-inset)]">
            <CefrSlider label="Current" value={current} onChange={level => {
              setCurrent(level);
              if (CEFR_LEVELS.indexOf(level) > CEFR_LEVELS.indexOf(target)) setTarget(level);
            }} />
            <CefrSlider label="Target" value={target} onChange={level => {
              setTarget(level);
              if (CEFR_LEVELS.indexOf(level) < CEFR_LEVELS.indexOf(current)) setCurrent(level);
            }} />
            {target.startsWith('C') && (
              <p className="text-xs text-muted">You can save this goal. Lessons currently go up to B2.</p>
            )}
          </div>
          {!hasTestResult && (
            <label className="flex items-center gap-2 mt-2 cursor-pointer text-xs text-primary">
              <input type="checkbox" className="accent-[var(--accent)]" checked={priorLevel === 'placed'}
                onChange={e => setPriorLevel(e.target.checked ? 'placed' : 'none')} />
              Check my level with a placement test
            </label>
          )}
        </fieldset>
      )}

      <label className="block">
        <span className="text-sm font-semibold text-primary">Need it by a certain date?</span>
        <span className="block text-xs text-muted mb-2">Optional. Close dates trim the path to what matters in time.</span>
        <input
          type="date"
          min={todayString()}
          value={targetDate}
          onChange={e => setTargetDate(e.target.value)}
          className="ios-input w-full"
        />
      </label>

      {!exam && (
        <fieldset>
          <legend className="text-sm font-semibold text-primary mb-2">How much French do you know?</legend>
          <div className="space-y-1.5">
            {LEVEL_OPTIONS.map(({ level, label, desc }) => (
              <label
                key={level}
                className="flex items-start gap-3 p-3 cursor-pointer"
                style={{ borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--bg-inset)' }}
              >
                <input
                  type="radio"
                  name="prior-level"
                  checked={priorLevel === level}
                  onChange={() => setPriorLevel(level)}
                  className="mt-1 accent-[var(--accent)]"
                />
                <span>
                  <span className="block text-sm font-medium text-primary">{label}</span>
                  <span className="block text-xs text-muted">{desc}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="flex flex-col gap-2 pt-1">
        <Button variant="primary" className="w-full" onClick={save} disabled={goals.length === 0}>
          {priorLevel === 'placed' && !hasTestResult ? 'Save and take the test →' : 'Build my path →'}
        </Button>
        <Button variant="ghost" className="w-full" onClick={onDone}>
          {cancelLabel}
        </Button>
      </div>
    </div>
  );
}
