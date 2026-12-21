// Screens (design §9). Everything except sign-in needs a session.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, createBrowserRouter, useLocation } from 'react-router';
import { ButtonLink } from '../components/ui/button.tsx';
import { Loading, Screen } from '../components/ui/screen.tsx';
import { AdminPage } from '../features/admin/admin-page.tsx';
import { IncidentPage } from '../features/incidents/incident-page.tsx';
import { IncidentsPage } from '../features/incidents/incidents-page.tsx';
import { GiftsPage } from '../features/gifts/gifts-page.tsx';
import { GiftsQueuePage } from '../features/manage/gifts-queue-page.tsx';
import { PayoutsPage } from '../features/manage/payouts-page.tsx';
import { ProofsPage } from '../features/manage/proofs-page.tsx';
import { QueuePage } from '../features/manage/queue-page.tsx';
import { WalletPage } from '../features/wallet/wallet-page.tsx';
import { SignInPage } from '../features/auth/sign-in-page.tsx';
import { VolunteerDetailPage } from '../features/manage/volunteer-detail-page.tsx';
import { VolunteersPage } from '../features/manage/volunteers-page.tsx';
import { AskMissionPage } from '../features/missions/ask-mission-page.tsx';
import { HostMissionPage } from '../features/missions/host-mission-page.tsx';
import { MissionPage } from '../features/missions/mission-page.tsx';
import { MissionsPage } from '../features/missions/missions-page.tsx';
import { HelpCategoryPage } from '../features/home/help-category-page.tsx';
import { HomePage } from '../features/home/home-page.tsx';
import { DigiLockerReturnPage } from '../features/me/digilocker-return-page.tsx';
import { ProfilePage } from '../features/me/profile-page.tsx';
import { SettingsPage } from '../features/me/settings-page.tsx';
import { ReportPage } from '../features/report/report-page.tsx';
import { ApplyPage } from '../features/volunteer/apply-page.tsx';
import { LiveTracker } from '../features/orders/live-tracker.tsx';
import { OrderAlerts } from '../features/orders/order-alerts.tsx';
import { OrdersPage } from '../features/orders/orders-page.tsx';
import { useMe } from '../lib/queries.ts';
import { useSession } from '../lib/session.ts';

function RequireSession({ children }: { children: ReactNode }) {
  const session = useSession();
  const location = useLocation();
  if (session.isPending) {
    return (
      <div className="mx-auto max-w-md px-4">
        <Loading />
      </div>
    );
  }
  if (!session.data) {
    return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search }} />;
  }
  return (
    <>
      {children}
      <OrderAlerts />
      <LiveTracker />
    </>
  );
}

function NotFound() {
  const { t } = useTranslation();
  return (
    <Screen back="/" title={t('app.notFound')}>
      <ButtonLink to="/" variant="lit">
        {t('app.goHome')}
      </ButtonLink>
    </Screen>
  );
}

const guarded = (element: ReactNode) => <RequireSession>{element}</RequireSession>;

/** Gifts and the wallet aren't for managers or the admin (21 Dec): they go to Home. */
function NotForManagers({ children }: { children: ReactNode }) {
  const me = useMe();
  if (me.data?.role === 'MANAGER' || me.data?.role === 'ADMIN') return <Navigate to="/" replace />;
  return children;
}

export const router = createBrowserRouter([
  { path: '/sign-in', element: <SignInPage /> },
  { path: '/', element: guarded(<HomePage />) },
  { path: '/help/:category', element: guarded(<HelpCategoryPage />) },
  { path: '/missions', element: guarded(<MissionsPage />) },
  { path: '/missions/new', element: guarded(<HostMissionPage />) },
  { path: '/missions/ask', element: guarded(<AskMissionPage />) },
  { path: '/missions/:missionId', element: guarded(<MissionPage />) },
  { path: '/report', element: guarded(<ReportPage />) },
  { path: '/me', element: guarded(<ProfilePage />) },
  { path: '/settings', element: guarded(<SettingsPage />) },
  { path: '/verify/digilocker', element: guarded(<DigiLockerReturnPage />) },
  { path: '/volunteer/apply', element: guarded(<ApplyPage />) },
  { path: '/manage/volunteers', element: guarded(<VolunteersPage />) },
  { path: '/manage/volunteers/:userId', element: guarded(<VolunteerDetailPage />) },
  { path: '/admin', element: guarded(<AdminPage />) },
  { path: '/incidents', element: guarded(<IncidentsPage />) },
  { path: '/incidents/:incidentId', element: guarded(<IncidentPage />) },
  { path: '/manage/queue', element: guarded(<QueuePage />) },
  {
    path: '/gifts',
    element: guarded(
      <NotForManagers>
        <GiftsPage />
      </NotForManagers>,
    ),
  },
  { path: '/manage/gifts', element: guarded(<GiftsQueuePage />) },
  {
    path: '/wallet',
    element: guarded(
      <NotForManagers>
        <WalletPage />
      </NotForManagers>,
    ),
  },
  { path: '/orders', element: guarded(<OrdersPage />) },
  { path: '/manage/videos', element: guarded(<ProofsPage />) },
  { path: '/manage/payouts', element: guarded(<PayoutsPage />) },
  { path: '*', element: <NotFound /> },
]);
