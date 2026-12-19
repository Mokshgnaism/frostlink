// A person's volunteer level as icon + word (QUA-3), shared by Home and Profile.
import type { Me } from '@frostlink/shared';
import { useTranslation } from 'react-i18next';
import { StatusBadge, type Tone } from '../../components/ui/status.tsx';

export type VolunteerLevel = 'APPLICANT' | 'APPROVED' | 'TRUSTED' | 'SUSPENDED';

export function volunteerLevel(me: Me): VolunteerLevel | null {
  if (!me.volunteer) return null;
  if (me.volunteer.suspended) return 'SUSPENDED';
  return me.volunteer.status;
}

export const LEVEL_TONE: Record<VolunteerLevel, Tone> = {
  APPLICANT: 'waiting',
  APPROVED: 'ok',
  TRUSTED: 'trusted',
  SUSPENDED: 'stopped',
};

export function LevelBadge({ level }: { level: VolunteerLevel }) {
  const { t } = useTranslation();
  return <StatusBadge tone={LEVEL_TONE[level]}>{t(`volunteer.status.${level}`)}</StatusBadge>;
}
