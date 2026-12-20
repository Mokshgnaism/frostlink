// Screens (design §9). Everything except sign-in needs a session.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, createBrowserRouter, useLocation } from 'react-router';
import { ButtonLink } from '../components/ui/button.tsx';
import { Loading, Screen } from '../components/ui/screen.tsx';
import { AdminPage } from '../features/admin/admin-page.tsx';
import { IncidentPage } from '../features/incidents/incident-page.tsx';
import { IncidentsPage } from '../features/incidents/incidents-page.tsx';
import { QueuePage } from '../features/manage/queue-page.tsx';
import { SignInPage } from '../features/auth/sign-in-page.tsx';
import { VolunteerDetailPage } from '../features/manage/volunteer-detail-page.tsx';
import { VolunteersPage } from '../features/manage/volunteers-page.tsx';
import { AskMissionPage } from '../features/missions/ask-mission-page.tsx';
import { HostMissionPage } from '../features/missions/host-mission-page.tsx';
import { MissionPage } from '../features/missions/mission-page.tsx';
import { MissionsPage } from '../features/missions/missions-page.tsx';
import { NearbyPage } from '../features/nearby/nearby-page.tsx';
import { ProfilePage } from '../features/me/profile-page.tsx';
import { ReportPage } from '../features/report/report-page.tsx';
import { ApplyPage } from '../features/volunteer/apply-page.tsx';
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
  return children;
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

export const router = createBrowserRouter([
  { path: '/sign-in', element: <SignInPage /> },
  { path: '/', element: guarded(<NearbyPage />) },
  { path: '/missions', element: guarded(<MissionsPage />) },
  { path: '/missions/new', element: guarded(<HostMissionPage />) },
  { path: '/missions/ask', element: guarded(<AskMissionPage />) },
  { path: '/missions/:missionId', element: guarded(<MissionPage />) },
  { path: '/report', element: guarded(<ReportPage />) },
  { path: '/me', element: guarded(<ProfilePage />) },
  { path: '/volunteer/apply', element: guarded(<ApplyPage />) },
  { path: '/manage/volunteers', element: guarded(<VolunteersPage />) },
  { path: '/manage/volunteers/:userId', element: guarded(<VolunteerDetailPage />) },
  { path: '/admin', element: guarded(<AdminPage />) },
  { path: '/incidents', element: guarded(<IncidentsPage />) },
  { path: '/incidents/:incidentId', element: guarded(<IncidentPage />) },
  { path: '/manage/queue', element: guarded(<QueuePage />) },
  { path: '*', element: <NotFound /> },
]);
