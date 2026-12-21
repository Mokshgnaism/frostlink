// The app's places (plan §2), in two shapes from one list:
// - phones: a bottom bar, with "Help someone" as the one lit control in the middle;
// - the sidebar: on tablets and laptops it sits on the left and the menu button (three lines,
//   beside the name) folds it to icons; on phones the same button opens it as a drawer.
// Reporting is always one tap away, but the app opens on the neighbourhood.
import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink } from 'react-router';
import { useIsDeliveryPartner } from '../../lib/orders.ts';
import { useMe } from '../../lib/queries.ts';
import { BrandName } from './brand-name.tsx';
import { ProfileCard } from './profile-card.tsx';
import { SignOutButton } from './sign-out-button.tsx';
import { setDrawer, toggleSidebar, useSidebar } from '../../lib/sidebar.ts';
import { DutyPill } from '../../features/volunteer/duty-status.tsx';
import {
  BagIcon,
  CameraIcon,
  CrossIcon,
  HomeIcon,
  FireIcon,
  GearIcon,
  GiftIcon,
  MenuIcon,
  PeopleIcon,
  PersonIcon,
  PlusIcon,
  RequestsIcon,
  ShieldIcon,
  WalletIcon,
  WindowMark,
} from './icons.tsx';

interface Place {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

function usePlaces() {
  const { t } = useTranslation();
  const me = useMe();
  const partner = useIsDeliveryPartner();
  const isManager = me.data?.role === 'MANAGER' || me.data?.role === 'ADMIN';
  const main: Place[] = [
    { to: '/', label: t('nav.home'), icon: <HomeIcon />, end: true },
    { to: '/missions', label: t('nav.missions'), icon: <FireIcon /> },
    { to: '/incidents', label: t('nav.requests'), icon: <RequestsIcon /> },
    // Coins, gifts and the wallet are for helpers and delivery partners; managers earn none and
    // never ask for a payout (21 Dec).
    ...(isManager
      ? []
      : [
          { to: '/gifts', label: t('nav.gifts'), icon: <GiftIcon /> },
          { to: '/wallet', label: t('nav.wallet'), icon: <WalletIcon /> },
        ]),
    // Delivery partners only: the orders offered to them (21 Dec).
    ...(partner ? [{ to: '/orders', label: t('nav.orders'), icon: <BagIcon /> }] : []),
  ];
  // Manager tools sit in the sidebar, not under Me → Settings: approving volunteers is their job.
  const extra: Place[] = isManager
    ? [
        { to: '/manage/volunteers', label: t('nav.volunteers'), icon: <PeopleIcon /> },
        { to: '/manage/queue', label: t('nav.queue'), icon: <ShieldIcon /> },
        // Gift requests are reached from the manager box on Home (21 Dec).
        { to: '/manage/videos', label: t('nav.deliveryVideos'), icon: <CameraIcon /> },
        { to: '/manage/payouts', label: t('nav.payouts'), icon: <WalletIcon /> },
        ...(me.data?.role === 'ADMIN'
          ? [{ to: '/admin', label: t('nav.managers'), icon: <ShieldIcon /> }]
          : []),
      ]
    : [];
  const profile: Place = { to: '/me', label: t('nav.me'), icon: <PersonIcon /> };
  // Managers neither go on duty nor ask for help from the sidebar (21 Dec).
  return { main, extra, me: profile, isManager };
}

function BarTab({ place }: { place: Place }) {
  return (
    <NavLink
      to={place.to}
      end={place.end ?? false}
      className={({ isActive }) =>
        `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-field text-xs font-semibold ${
          isActive ? 'text-frost' : 'text-haze hover:text-frost'
        }`
      }
    >
      {({ isActive }) => (
        <>
          {place.icon}
          <span className={isActive ? 'border-b-2 border-lamp' : 'border-b-2 border-transparent'}>
            {place.label}
          </span>
        </>
      )}
    </NavLink>
  );
}

/** Phones only (below md). */
export function TabBar() {
  const { t } = useTranslation();
  const places = usePlaces();
  const [nearby, missions, requests] = places.main;
  return (
    <nav
      aria-label={t('nav.label')}
      className="glass fixed inset-x-0 bottom-0 z-20 border-t border-mist bg-night md:hidden"
    >
      <div className="mx-auto flex max-w-xl items-center gap-1 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {nearby ? <BarTab place={nearby} /> : null}
        {missions ? <BarTab place={missions} /> : null}
        {places.isManager ? null : (
          <NavLink
            to="/report"
            aria-label={t('nav.help')}
            className="lit mx-1 grid size-12 shrink-0 place-items-center rounded-full"
          >
            <PlusIcon size={24} />
          </NavLink>
        )}
        {requests ? <BarTab place={requests} /> : null}
        <BarTab place={places.me} />
      </div>
    </nav>
  );
}

function SideLink({ place, expanded }: { place: Place; expanded: boolean }) {
  return (
    <NavLink
      to={place.to}
      end={place.end ?? false}
      title={expanded ? undefined : place.label}
      onClick={() => {
        setDrawer(false);
      }}
      className={({ isActive }) =>
        `flex min-h-12 items-center gap-4 rounded-field px-3 transition-colors hover:bg-fog ${
          isActive ? 'bg-fog font-bold text-frost' : 'text-frost/85'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <span className={`shrink-0 ${isActive ? 'text-lamp' : ''}`}>{place.icon}</span>
          {expanded ? <span className="truncate">{place.label}</span> : null}
        </>
      )}
    </NavLink>
  );
}

/** The three-line button. On phones it opens the drawer; from md up it folds the sidebar. */
export function MenuButton({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const { open } = useSidebar();
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDrawer(true);
        }}
        aria-label={t('nav.open')}
        className={`grid size-12 shrink-0 place-items-center rounded-field text-frost hover:bg-fog md:hidden ${className}`}
      >
        <MenuIcon />
      </button>
      <button
        type="button"
        onClick={toggleSidebar}
        aria-label={open ? t('nav.collapse') : t('nav.expand')}
        aria-expanded={open}
        className={`hidden size-12 shrink-0 place-items-center rounded-field text-frost hover:bg-fog md:grid ${className}`}
      >
        <MenuIcon />
      </button>
    </>
  );
}

function SideContent({ expanded, drawer }: { expanded: boolean; drawer: boolean }) {
  const { t } = useTranslation();
  const places = usePlaces();
  return (
    <>
      <div className={`mb-6 flex items-center gap-1 ${expanded ? '' : 'justify-center'}`}>
        {drawer ? (
          <button
            type="button"
            onClick={() => {
              setDrawer(false);
            }}
            aria-label={t('nav.close')}
            className="grid size-12 shrink-0 place-items-center rounded-field hover:bg-fog"
          >
            <CrossIcon />
          </button>
        ) : (
          <MenuButton />
        )}
        {expanded ? (
          <Link
            to="/"
            onClick={() => {
              setDrawer(false);
            }}
            className="flex min-w-0 items-center gap-2.5 rounded-field px-1"
          >
            <WindowMark size={30} />
            <BrandName className="truncate text-xl" />
          </Link>
        ) : null}
      </div>
      {/* The links scroll when there are many; profile and sign out stay at the bottom. */}
      <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1 pb-2">
        {places.main.map((place) => (
          <SideLink key={place.to} place={place} expanded={expanded} />
        ))}
        {places.extra.length > 0 ? (
          <div className="mt-2 flex flex-col gap-1 border-t border-mist pt-3">
            {places.extra.map((place) => (
              <SideLink key={place.to} place={place} expanded={expanded} />
            ))}
          </div>
        ) : null}
        {places.isManager ? null : (
          <NavLink
            to="/report"
            title={expanded ? undefined : t('nav.help')}
            onClick={() => {
              setDrawer(false);
            }}
            className={`lit mt-3 flex min-h-12 items-center gap-2 rounded-field font-bold ${
              expanded ? 'px-3' : 'justify-center'
            }`}
          >
            <PlusIcon />
            {expanded ? <span className="truncate">{t('nav.help')}</span> : null}
          </NavLink>
        )}
      </div>
      <div className="mt-auto shrink-0 pt-2">
        {places.isManager ? null : <DutyPill expanded={expanded} />}
        <SideLink
          place={{ to: '/settings', label: t('nav.settings'), icon: <GearIcon /> }}
          expanded={expanded}
        />
        <div className="mt-2 border-t border-mist pt-2">
          <ProfileCard expanded={expanded} />
          <SignOutButton expanded={expanded} />
        </div>
      </div>
    </>
  );
}

/** The left sidebar from md up (open or folded), and the drawer on phones. */
export function SideNav() {
  const { t } = useTranslation();
  const { open, drawer } = useSidebar();

  // Escape closes the drawer, as any sheet does.
  useEffect(() => {
    if (!drawer) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [drawer]);

  return (
    <>
      <nav
        aria-label={t('nav.label')}
        className={`glass sidebar fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-mist bg-night px-3 py-4 md:flex ${
          open ? 'w-64' : 'w-[4.5rem]'
        }`}
      >
        <SideContent expanded={open} drawer={false} />
      </nav>

      {drawer ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            aria-label={t('nav.close')}
            className="drawer-scrim absolute inset-0 bg-black/70"
            onClick={() => {
              setDrawer(false);
            }}
          />
          <nav
            aria-label={t('nav.label')}
            className="glass drawer absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-mist bg-night px-3 py-4"
          >
            <SideContent expanded drawer />
          </nav>
        </div>
      ) : null}
    </>
  );
}
