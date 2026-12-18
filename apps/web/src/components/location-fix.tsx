// The location fix instrument (DESIGN.md: the one bold element). The person's position is the
// centre; the disc is how far off it could be, on a log scale, tightening as the GPS settles.
// The map below it (location-map.tsx) shows the same fix in place and takes a pin.
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { fixQuality, type FixState, type LocationFix } from '../lib/use-location-fix.ts';
import { CheckIcon, WarningIcon } from './ui/icons.tsx';

const OUTER = 124;
const INNER = 10;
const MIN_M = 3;
const MAX_M = 2000;
/** Decades, so the rings are evenly spaced on the log scale. */
const RINGS = [10, 100, 1000] as const;

/** Metres → radius in the dial, log scale so 5 m and 500 m both read clearly. */
function radiusFor(metres: number): number {
  const clamped = Math.min(Math.max(metres, MIN_M), MAX_M);
  const ratio = Math.log(clamped / MIN_M) / Math.log(MAX_M / MIN_M);
  return INNER + ratio * (OUTER - INNER);
}

const DISC_TONE = {
  GOOD: { fill: 'var(--color-ice)', text: 'text-ice' },
  FAIR: { fill: 'var(--color-frost)', text: 'text-frost' },
  ROUGH: { fill: 'var(--color-ember)', text: 'text-ember' },
} as const;

export function formatAccuracy(t: TFunction, metres: number): string {
  return metres >= 1000
    ? t('location.accuracyKm', { km: (metres / 1000).toFixed(1) })
    : t('location.accuracy', { metres });
}

export function LocationFixDial({
  state,
  fix,
  readings,
  decimals = 5,
  compact = false,
}: {
  state: FixState;
  fix: LocationFix | null;
  readings: number;
  /** How precisely to print the coordinates: 3 for a saved home (about 100 m). */
  decimals?: number;
  /** Smaller, when a map below shows the same fix. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const quality = fix ? fixQuality(fix.accuracyM) : null;
  const tone = quality ? DISC_TONE[quality] : null;
  const scale = fix ? radiusFor(fix.accuracyM) / OUTER : 0;
  const locating = state === 'LOCATING';

  const label = fix
    ? t('location.instrumentLabel', {
        metres: fix.accuracyM,
        quality: t(`location.quality.${quality ?? 'ROUGH'}`),
      })
    : t('location.instrumentIdle');

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox="-140 -140 280 280"
        className={`w-full ${compact ? 'max-w-[10rem]' : 'max-w-[18rem]'}`}
        role="img"
        aria-label={label}
      >
        <defs>
          <radialGradient id="fix-sweep-gradient" cx="0" cy="0" r="1">
            <stop offset="0" stopColor="var(--color-haze)" stopOpacity="0" />
            <stop offset="1" stopColor="var(--color-haze)" stopOpacity="0.28" />
          </radialGradient>
        </defs>

        {/* Ranging rings */}
        {RINGS.map((metres) => (
          <circle
            key={metres}
            r={radiusFor(metres)}
            fill="none"
            stroke="var(--color-mist)"
            strokeWidth="1.25"
          />
        ))}
        <circle r={OUTER} fill="none" stroke="var(--color-mist)" strokeWidth="2" />
        {[0, 90, 180, 270].map((angle) => (
          <line
            key={angle}
            x1="0"
            y1={-OUTER - 2}
            x2="0"
            y2={-OUTER - 10}
            stroke="var(--color-haze)"
            strokeWidth="2"
            strokeLinecap="round"
            transform={`rotate(${String(angle)})`}
          />
        ))}

        {/* Searching: a slow sweep, only while the phone is being asked */}
        {locating ? (
          <path
            className="fix-sweep"
            d={`M0 0 L${String(OUTER)} 0 A${String(OUTER)} ${String(OUTER)} 0 0 0 ${String(
              OUTER * Math.cos(-Math.PI / 4),
            )} ${String(OUTER * Math.sin(-Math.PI / 4))} Z`}
            fill="url(#fix-sweep-gradient)"
          />
        ) : null}

        {/* The accuracy disc */}
        <circle
          className="fix-disc"
          r={OUTER}
          fill={tone?.fill ?? 'transparent'}
          fillOpacity="0.16"
          stroke={tone?.fill ?? 'transparent'}
          strokeWidth={2 / Math.max(scale, 0.05)}
          style={{ transform: `scale(${String(scale)})` }}
        />

        {/* Ring distances, drawn over the disc so they stay readable */}
        {RINGS.map((metres) => {
          const r = radiusFor(metres);
          return (
            <text
              key={metres}
              x={r * Math.cos(-Math.PI / 4) + 4}
              y={r * Math.sin(-Math.PI / 4) - 4}
              fill="var(--color-haze)"
              stroke="var(--color-night)"
              strokeWidth="3"
              paintOrder="stroke"
              fontSize="11"
              fontFamily="var(--font-sans)"
            >
              {metres >= 1000
                ? t('location.ringKm', { km: metres / 1000 })
                : t('location.ring', { metres })}
            </text>
          );
        })}

        {/* You */}
        <circle r="5" fill={fix ? 'var(--color-frost)' : 'var(--color-mist)'} />
        <circle
          r="9"
          fill="none"
          stroke={fix ? 'var(--color-frost)' : 'var(--color-mist)'}
          strokeWidth="1.5"
        />
      </svg>

      <div className="mt-2 flex min-h-24 flex-col items-center text-center" aria-live="polite">
        {fix && quality && tone ? (
          <>
            <p className="sign text-3xl">{formatAccuracy(t, fix.accuracyM)}</p>
            <p className={`mt-1 flex items-center gap-1.5 font-semibold ${tone.text}`}>
              {quality === 'ROUGH' ? <WarningIcon size={18} /> : <CheckIcon size={18} />}
              {t(`location.quality.${quality}`)}
            </p>
            <p className="mt-1 max-w-xs text-sm text-haze">
              {locating ? t('location.settling') : t(`location.qualityHint.${quality}`)}
            </p>
            <p className="mt-2 flex gap-4 text-sm text-haze tabular-nums">
              <span>
                {t('location.coordinates', {
                  lat: fix.point.lat.toFixed(decimals),
                  lng: fix.point.lng.toFixed(decimals),
                })}
              </span>
              <span>{t('location.readings', { count: readings })}</span>
            </p>
          </>
        ) : locating ? (
          <p className="sign mt-4 text-xl text-haze">{t('location.locating')}</p>
        ) : null}
      </div>
    </div>
  );
}
