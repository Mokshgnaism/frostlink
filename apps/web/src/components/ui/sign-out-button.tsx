// Sign out, under the profile card in the sidebar (21 Dec). Forgets the saved location too.
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { endSession } from '../../lib/auth.ts';
import { clearHere } from '../../lib/here.ts';
import { setDrawer } from '../../lib/sidebar.ts';
import { SignOutIcon } from './icons.tsx';

export function SignOutButton({ expanded }: { expanded: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return (
    <button
      type="button"
      title={expanded ? undefined : t('app.signOut')}
      onClick={() => {
        setDrawer(false);
        void endSession().then(async () => {
          clearHere();
          queryClient.clear();
          await navigate('/sign-in', { replace: true });
        });
      }}
      className={`flex min-h-11 w-full items-center gap-4 rounded-field px-3 text-haze transition-colors hover:bg-fog hover:text-frost ${
        expanded ? '' : 'justify-center'
      }`}
    >
      <SignOutIcon className="shrink-0" />
      {expanded ? <span>{t('app.signOut')}</span> : null}
    </button>
  );
}
