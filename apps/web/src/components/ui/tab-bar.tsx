// The four places of the app (plan §2). "Help someone" sits in the middle as the one lit
// control: reporting is always one tap away, but the app is about the neighbourhood.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import { FireIcon, PersonIcon, PlusIcon, StreetIcon } from './icons.tsx';

function Tab({
  to,
  label,
  icon,
  end = false,
}: {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-field text-xs font-semibold ${
          isActive ? 'text-frost' : 'text-haze hover:text-frost'
        }`
      }
    >
      {({ isActive }) => (
        <>
          {icon}
          <span className={isActive ? 'border-b-2 border-lamp' : 'border-b-2 border-transparent'}>
            {label}
          </span>
        </>
      )}
    </NavLink>
  );
}

export function TabBar() {
  const { t } = useTranslation();
  return (
    <nav
      aria-label={t('nav.label')}
      className="fixed inset-x-0 bottom-0 z-20 border-t border-mist/60 bg-night/95 backdrop-blur-sm"
    >
      <div className="mx-auto flex max-w-md items-center gap-1 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <Tab to="/" end label={t('nav.nearby')} icon={<StreetIcon />} />
        <Tab to="/missions" label={t('nav.missions')} icon={<FireIcon />} />
        <NavLink
          to="/report"
          className="lit mx-1 flex h-12 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-bold"
        >
          <PlusIcon size={20} />
          {t('nav.help')}
        </NavLink>
        <Tab to="/me" label={t('nav.me')} icon={<PersonIcon />} />
      </div>
    </nav>
  );
}
