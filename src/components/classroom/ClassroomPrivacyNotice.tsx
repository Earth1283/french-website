import { Eye, Lock, Server, Flag, KeyRound } from 'lucide-react';
import type { ReactNode } from 'react';

function Row({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span
        className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5"
        style={{ backgroundColor: 'var(--accent-tint)', color: 'var(--accent)' }}
      >
        {icon}
      </span>
      <div>
        <p className="text-sm font-semibold text-primary">{title}</p>
        <p className="text-xs text-muted mt-0.5 leading-relaxed">{children}</p>
      </div>
    </div>
  );
}

export function ClassroomPrivacyNotice() {
  return (
    <div className="space-y-4">
      <Row icon={<Eye size={13} />} title="Your teacher can see">
        Your name, sign-in username or email, language level when one is set, class memberships,
        assignment completion and scores. They can also see, for the whole class at once, which questions students commonly get
        wrong — as a chart of counts, not a list of who missed what.
      </Row>
      <Row icon={<Lock size={13} />} title="Assignment messages">
        Questions and replies are visible to you and the teachers of that class. Other students cannot read them.
      </Row>
      <Row icon={<Flag size={13} />} title="If you flag a question">
        Your name is attached to it — flags go straight to your teacher on purpose, so that one's not
        anonymous.
      </Row>
      <Row icon={<KeyRound size={13} />} title="About your password">
        The server stores a password hash. If your teacher gives you a temporary password, choose your
        own at first sign-in. Your recovery code or a teacher reset can help if you forget your password.
      </Row>
      <Row icon={<Lock size={13} />} title="Stays private">
        Which specific question <em>you personally</em> got wrong (only class-wide patterns are visible, not
        per-student), and your regular progress on this device (XP, streaks, badges) — a separate,
        local-only account that's never sent anywhere.
      </Row>
      <Row icon={<Server size={13} />} title="Where it's stored">
        On your teacher's own self-hosted server — not on servers run by the people who made this website,
        and not shared with any other teacher's server.
      </Row>
    </div>
  );
}
