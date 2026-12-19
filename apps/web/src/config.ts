// Build-time settings. `scripts/web-env.ts` writes them to apps/web/.env.local from SSM.
function required(name: string, value: string | undefined): string {
  if (!value)
    throw new Error(`Missing ${name}. Run: corepack pnpm --filter @frostlink/scripts web-env`);
  return value;
}

export const config = {
  apiUrl: required('VITE_API_URL', import.meta.env.VITE_API_URL as string | undefined),
  userPoolId: required(
    'VITE_USER_POOL_ID',
    import.meta.env.VITE_USER_POOL_ID as string | undefined,
  ),
  webClientId: required(
    'VITE_WEB_CLIENT_ID',
    import.meta.env.VITE_WEB_CLIENT_ID as string | undefined,
  ),
  /** Amazon Location key for map tiles; empty means no map, and the dial alone still works. */
  mapKey: (import.meta.env.VITE_MAP_KEY as string | undefined) ?? '',
  mapRegion: 'ap-south-1',
  /** POST /reports exists on this stage (P3's intake). Until then the form keeps drafts only. */
  reportsLive: import.meta.env.VITE_REPORTS_LIVE === 'true',
} as const;
