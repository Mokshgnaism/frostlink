// Whether someone is signed in, cached so every screen doesn't ask Cognito again.
import { useQuery } from '@tanstack/react-query';
import { idToken } from './auth.ts';

export const sessionKey = ['session'] as const;

export function useSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: async () => (await idToken().catch(() => null)) !== null,
    staleTime: 60_000,
  });
}
