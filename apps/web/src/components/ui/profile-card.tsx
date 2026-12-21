// The person at the bottom of the sidebar (21 Dec): photo, name and where they are now.
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import { useHere } from '../../lib/here.ts';
import { useMe } from '../../lib/queries.ts';
import { setDrawer } from '../../lib/sidebar.ts';
import { Avatar } from './avatar.tsx';

export function ProfileCard({ expanded }: { expanded: boolean }) {
  const { t } = useTranslation();
  const me = useMe();
  const here = useHere();
  const name = me.data?.fullName ?? me.data?.displayName ?? t('nav.me');
  const place =
    here?.kind === 'TYPED'
      ? here.text
      : here?.kind === 'GPS'
        ? (here.placeName ?? t('profile.locationSet'))
        : t('profile.noLocation');
  return (
    <NavLink
      to="/me"
      title={expanded ? undefined : name}
      onClick={() => {
        setDrawer(false);
      }}
      className={({ isActive }) =>
        `flex min-h-14 items-center gap-3 rounded-field px-2 py-2 transition-colors hover:bg-fog ${
          isActive ? 'bg-fog' : ''
        } ${expanded ? '' : 'justify-center'}`
      }
    >
      {me.data?.photoUrl ? (
        <img src={me.data.photoUrl} alt="" className="size-10 shrink-0 rounded-full object-cover" />
      ) : (
        <Avatar name={name} size={40} />
      )}
      {expanded ? (
        <span className="min-w-0">
          <span className="block truncate font-semibold">{name}</span>
          <span className="block truncate text-sm text-haze">{place}</span>
        </span>
      ) : null}
    </NavLink>
  );
}
