import {BellOff,BookOpen,HardDrive} from "lucide-react";
import { useState } from 'react';
import { motion } from 'framer-motion';
import { REVEAL, STEP_FORWARD } from '../../utils/motion';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { FrenchFlag } from '../ui/FrenchFlag';
import { useProgressStore } from '../../stores/progressStore';
import { PersonalizeForm } from './PersonalizeForm';
import { UNITS } from '../../data/units';

interface OnboardingModalProps {
  open: boolean;
}

export function OnboardingModal({ open }: OnboardingModalProps) {
  const { setOnboardingDone } = useProgressStore();
  const [step, setStep] = useState<'welcome' | 'personalize'>('welcome');

  return (
    <Modal open={open} label="Welcome to Bonjour Survival" closeable={false}>
      {step === 'personalize' ? (
        <motion.div
          key="personalize"
          {...STEP_FORWARD}
        >
          <h2 className="text-xl font-bold text-primary mb-1 font-display">Make it yours</h2>
          <p className="text-xs text-muted mb-5">
            Three quick questions shape the order of your lessons. Stored on this device only.
          </p>
          <PersonalizeForm onDone={setOnboardingDone} cancelLabel="Skip — use the standard order" />
        </motion.div>
      ) : (
        <motion.div
          {...REVEAL}
        >
          <div className="text-center mb-5">
            <div className="mb-3 flex justify-center">
              <FrenchFlag size={56} />
            </div>
            <h2 className="text-2xl font-bold text-primary mb-2 font-display">Bienvenue!</h2>
            <p className="text-[--text-secondary] text-sm leading-relaxed">
              You've been teleported to France. Here's how this works.
            </p>
          </div>

          <div className="space-y-3 mb-6 p-4" style={{ backgroundColor: 'var(--bg-inset)', borderRadius: 'var(--radius-sm)' }}>
            {[
              { icon: BellOff, title: 'No nagging.', desc: "Study at your own pace. Your phone won't judge you." },
              { icon: BookOpen, title: 'Everything is open.', desc: `All ${UNITS.length} units are accessible from day one. Skip whatever you want.` },
              { icon: HardDrive, title: 'Your data stays here.', desc: 'Independent study stays on this device. Classroom submissions go to your teacher.' },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="flex gap-3 items-start">
                <span className="text-xl leading-none mt-0.5"><Icon size={19}/></span>
                <div>
                  <p className="text-sm font-semibold text-[--text-primary]">{title}</p>
                  <p className="text-xs text-[--text-muted] leading-relaxed mt-0.5">{desc}</p>
                </div>
              </div>
            ))}
          </div>

          <Button variant="primary" className="w-full" onClick={() => setStep('personalize')}>
            Let's go! →
          </Button>
        </motion.div>
      )}
    </Modal>
  );
}
