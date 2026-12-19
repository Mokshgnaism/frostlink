// Every screen: a slim top bar, one column of content, and a dock holding the one primary
// action within thumb reach (DESIGN.md, layout).
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { BackIcon, PersonIcon, WindowMark } from './icons.tsx';
import { TabBar } from './tab-bar.tsx';

export function Screen({
  title,
  back,
  dock,
  wide = false,
  tabs = false,
  actions,
  children,
}: {
  /** Shown as the screen's heading; omit on Home, where the mark stands in. */
  title?: string;
  /** Where the back arrow goes: a path, or a step back inside the screen. */
  back?: string | (() => void);
  dock?: ReactNode;
  wide?: boolean;
  /** Top-level screens (Nearby, Missions, Me) show the tab bar instead of a dock. */
  tabs?: boolean;
  /** Extra controls at the right of the top bar. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const width = wide ? 'max-w-5xl' : 'max-w-md';
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b border-mist/60 bg-night/95 backdrop-blur-sm">
        <div className={`mx-auto flex h-14 items-center gap-2 px-3 ${width}`}>
          {typeof back === 'function' ? (
            <button
              type="button"
              onClick={back}
              className="-ml-1 grid size-12 place-items-center rounded-field hover:bg-fog"
              aria-label={t('app.back')}
            >
              <BackIcon />
            </button>
          ) : back ? (
            <Link
              to={back}
              className="-ml-1 grid size-12 place-items-center rounded-field hover:bg-fog"
              aria-label={t('app.back')}
            >
              <BackIcon />
            </Link>
          ) : (
            <Link
              to="/"
              className="flex items-center gap-2 rounded-field pr-2"
              aria-label={t('app.name')}
            >
              <WindowMark size={32} />
              <span className="sign text-lg">{t('app.name')}</span>
            </Link>
          )}
          <span className="flex-1" />
          {actions}
          {tabs ? null : (
            <Link
              to="/me"
              className="grid size-12 place-items-center rounded-field text-haze hover:bg-fog hover:text-frost"
              aria-label={t('app.account')}
            >
              <PersonIcon />
            </Link>
          )}
        </div>
      </header>

      <main
        className={`mx-auto w-full flex-1 px-4 pt-6 ${dock || tabs ? 'pb-32' : 'pb-12'} ${width}`}
      >
        {title ? <h1 className="sign mb-6 text-2xl">{title}</h1> : null}
        {children}
      </main>

      {tabs && !dock ? <TabBar /> : null}
      {dock ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-mist/60 bg-fog/95 backdrop-blur-sm">
          <div
            className={`mx-auto px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] ${width}`}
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

export function Loading() {
  const { t } = useTranslation();
  return (
    <p role="status" className="flex items-center gap-3 py-10 text-haze">
      <span className="size-3 animate-pulse rounded-sm bg-lamp motion-reduce:animate-none" />
      {t('app.loading')}
    </p>
  );
}
