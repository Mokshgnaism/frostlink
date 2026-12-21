// Every signed-in screen (DESIGN.md, layout): the sidebar (folding on laptops, a drawer on
// phones), content across the full width (forms keep a readable measure, aligned left), an
// optional right column on wide screens, and on phones the tab bar or a dock with the one
// primary action within thumb reach.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Snowfall } from '../../features/auth/snowfall.tsx';
import { WINTER } from '../../theme.ts';
import { BrandName } from './brand-name.tsx';
import { BackIcon, PersonIcon, WindowMark } from './icons.tsx';
import { PageSkeleton } from './skeleton.tsx';
import { useSidebar } from '../../lib/sidebar.ts';
import { MenuButton, SideNav, TabBar } from './tab-bar.tsx';

export function Screen({
  title,
  back,
  dock,
  wide = false,
  tabs = false,
  actions,
  aside,
  children,
}: {
  /** Shown as the screen's heading; omit on Home, where the mark stands in. */
  title?: string;
  /** Where the back arrow goes: a path, or a step back inside the screen. */
  back?: string | (() => void);
  dock?: ReactNode;
  wide?: boolean;
  /** Top-level screens (Nearby, Missions, Requests, Me) show the tab bar on phones. */
  tabs?: boolean;
  /** Extra controls at the right of the top bar. */
  actions?: ReactNode;
  /** A right-hand column, beside the content on wide screens (xl) and hidden below. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { open } = useSidebar();
  // Feeds and lists use the whole width; forms keep a readable measure, aligned left.
  const measure = wide || tabs ? '' : 'max-w-2xl';
  const offset = open ? 'md:pl-64' : 'md:pl-[4.5rem]';
  const dockOffset = open ? 'md:left-64' : 'md:left-[4.5rem]';
  return (
    <div className={`content-offset flex min-h-dvh flex-col ${offset}`}>
      {WINTER ? <Snowfall className="z-[-1]" /> : null}
      <SideNav />
      {/* On phones the bar always shows (menu, name); from md up only when it has a job. */}
      <header
        className={`glass sticky top-0 z-20 border-b border-mist bg-night ${back || actions ? '' : 'md:hidden'}`}
      >
        <div className="flex h-14 items-center gap-1 px-2 md:px-6">
          {back ? null : <MenuButton className="md:hidden" />}
          {typeof back === 'function' ? (
            <button
              type="button"
              onClick={back}
              className="grid size-12 place-items-center rounded-field hover:bg-fog"
              aria-label={t('app.back')}
            >
              <BackIcon />
            </button>
          ) : back ? (
            <Link
              to={back}
              className="grid size-12 place-items-center rounded-field hover:bg-fog"
              aria-label={t('app.back')}
            >
              <BackIcon />
            </Link>
          ) : (
            <Link
              to="/"
              className="flex items-center gap-2 rounded-field pr-2 md:hidden"
              aria-label={t('app.name')}
            >
              <WindowMark size={30} />
              <BrandName className="text-lg" />
            </Link>
          )}
          <span className="flex-1" />
          {actions}
          {tabs ? null : (
            <Link
              to="/me"
              className="grid size-12 place-items-center rounded-field text-haze hover:bg-fog hover:text-frost md:hidden"
              aria-label={t('app.account')}
            >
              <PersonIcon />
            </Link>
          )}
        </div>
      </header>

      <div
        className={`grid w-full flex-1 gap-10 px-4 pt-6 sm:px-6 lg:px-10 lg:pt-8 ${
          dock || tabs ? 'pb-32 md:pb-12' : 'pb-12'
        } ${aside ? 'xl:grid-cols-[minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]' : ''}`}
      >
        <main className={`panel w-full min-w-0 ${measure}`}>
          {title ? <h1 className="sign mb-6 text-2xl">{title}</h1> : null}
          {children}
        </main>
        {aside ? (
          <aside className="panel sticky top-8 hidden h-fit border-l border-mist pl-10 xl:block">
            {aside}
          </aside>
        ) : null}
      </div>

      {tabs && !dock ? <TabBar /> : null}
      {dock ? (
        <div
          className={`glass content-offset fixed inset-x-0 bottom-0 z-20 border-t border-mist bg-night ${dockOffset}`}
        >
          <div
            className={`px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 lg:px-10 ${measure ? 'max-w-3xl' : ''}`}
          >
            {dock}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** A plain message block, for information or an error with its next step. */
export function Notice({
  tone = 'info',
  icon,
  children,
}: {
  tone?: 'info' | 'danger';
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`flex gap-3 rounded-group px-4 py-3 ${
        tone === 'danger' ? 'bg-ember/12 text-frost ring-2 ring-ember/50' : 'bg-fog text-frost'
      }`}
    >
      {icon ? <span className={tone === 'danger' ? 'text-ember' : 'text-haze'}>{icon}</span> : null}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Skeleton shapes while a screen loads (one sweep, no spinner). */
export function Loading() {
  return <PageSkeleton />;
}
