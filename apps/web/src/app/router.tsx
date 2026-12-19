// Screens (design §9). Everything except sign-in needs a session.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, createBrowserRouter, useLocation } from 'react-router';
import { ButtonLink } from '../components/ui/button.tsx';
import { Loading, Screen } from '../components/ui/screen.tsx';
import { AdminPage } from '../features/admin/admin-page.tsx';
import { SignInPage } from '../features/auth/sign-in-page.tsx';
import { HomePage } from '../features/home/home-page.tsx';
import { VolunteerDetailPage } from '../features/manage/volunteer-detail-page.tsx';
import { VolunteersPage } from '../features/manage/volunteers-page.tsx';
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
  { path: '/', element: guarded(<HomePage />) },
  { path: '/report', element: guarded(<ReportPage />) },
  { path: '/me', element: guarded(<ProfilePage />) },
  { path: '/volunteer/apply', element: guarded(<ApplyPage />) },
  { path: '/manage/volunteers', element: guarded(<VolunteersPage />) },
  { path: '/manage/volunteers/:userId', element: guarded(<VolunteerDetailPage />) },
  { path: '/admin', element: guarded(<AdminPage />) },
  { path: '*', element: <NotFound /> },
]);
