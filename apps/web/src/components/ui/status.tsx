// Status is icon + word + colour, never colour alone (QUA-3).
import type { ReactNode } from 'react';
import { CheckIcon, ClockIcon, PauseIcon, ShieldIcon, WarningIcon } from './icons.tsx';

export type Tone = 'ok' | 'trusted' | 'waiting' | 'stopped' | 'danger';

const tones: Record<Tone, { className: string; icon: ReactNode }> = {
  ok: { className: 'text-ice border-ice/50', icon: <CheckIcon size={16} /> },
  trusted: { className: 'text-ice border-ice/50', icon: <ShieldIcon size={16} /> },
  waiting: { className: 'text-haze border-dashed border-haze/70', icon: <ClockIcon size={16} /> },
  stopped: { className: 'text-ember border-ember/60', icon: <PauseIcon size={16} /> },
  danger: { className: 'text-ember border-ember/60', icon: <WarningIcon size={16} /> },
};

export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  const style = tones[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border-2 px-2.5 py-0.5 text-sm font-semibold ${style.className}`}
    >
      {style.icon}
      {children}
    </span>
  );
}
