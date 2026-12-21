// Home (replaces Nearby as the first tab): your numbers per role at the top (21 Dec: reporter,
// delivery person, helper with coins, manager), the four ways to help (blankets, warm clothes,
// food, transport), then the neighbourhood feed. Your location lives in Profile → Settings.
// Managers run the other work and don't help themselves, so they don't see the ways to help.
import { useMe } from '../../lib/queries.ts';
import { NearbyPage } from '../nearby/nearby-page.tsx';
import { HelpCategories } from './help-categories.tsx';
import { RoleStats } from './role-stats.tsx';

export function HomePage() {
  const me = useMe();
  const isManager = me.data?.role === 'MANAGER' || me.data?.role === 'ADMIN';
  return (
    <NearbyPage
      lead={(current) => (
        <>
          <RoleStats current={current} />
          {isManager || me.isPending ? null : <HelpCategories />}
        </>
      )}
    />
  );
}
