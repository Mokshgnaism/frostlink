// Icons drawn for FrostLink (DESIGN.md): 24 px grid, 2 px round strokes, no icon library.
import type { ReactNode, SVGProps } from 'react';
import { WINTER } from '../../theme.ts';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Stroke({ size = 24, children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export const BackIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M15 5l-7 7 7 7" />
  </Stroke>
);

export const ChevronIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M9 5l7 7-7 7" />
  </Stroke>
);

export const CheckIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Stroke>
);

export const CrossIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Stroke>
);

export const ClockIcon = (props: IconProps) => (
  <Stroke {...props}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Stroke>
);

export const WarningIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M12 3.5L21.5 20h-19z" />
    <path d="M12 10v4.5M12 17.2v.1" />
  </Stroke>
);

export const PauseIcon = (props: IconProps) => (
  <Stroke {...props}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M10 9v6M14 9v6" />
  </Stroke>
);

export const ShieldIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M12 3l7.5 3v5.5c0 4.5-3.2 8-7.5 9.5-4.3-1.5-7.5-5-7.5-9.5V6z" />
    <path d="M8.8 12l2.2 2.2 4.2-4.4" />
  </Stroke>
);

export const HomeIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M4 20v-9l8-6.5 8 6.5v9z" />
    <rect x="9.5" y="12" width="5" height="5" rx="0.5" />
  </Stroke>
);

export const PersonIcon = (props: IconProps) => (
  <Stroke {...props}>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
  </Stroke>
);

export const PhoneIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M6.5 3.5h3l1.5 4.5-2 1.5a11 11 0 005.5 5.5l1.5-2 4.5 1.5v3a2 2 0 01-2 2A16.5 16.5 0 014.5 5.5a2 2 0 012-2z" />
  </Stroke>
);

export const CrosshairIcon = (props: IconProps) => (
  <Stroke {...props}>
    <circle cx="12" cy="12" r="7" />
    <path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4" />
    <circle cx="12" cy="12" r="1" fill="currentColor" />
  </Stroke>
);

export const CameraIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z" />
    <circle cx="12" cy="13" r="3.5" />
  </Stroke>
);

/** The winter theme's mark: a light-blue snowflake, six arms with two branches each. */
export function SnowflakeMark({ size = 28 }: { size?: number }) {
  const arm = 'M32 32V6M32 14l-7-7M32 14l7-7M32 23l-6-5M32 23l6-5';
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <g
        fill="none"
        stroke="var(--color-sky)"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {[0, 60, 120, 180, 240, 300].map((angle) => (
          <path key={angle} d={arm} transform={`rotate(${String(angle)} 32 32)`} />
        ))}
      </g>
      <circle cx="32" cy="32" r="4" fill="var(--color-sky)" />
    </svg>
  );
}

/** The FrostLink mark: the snowflake in the winter theme, the lit window otherwise. */
export function WindowMark({ size = 28 }: { size?: number }) {
  if (WINTER) return <SnowflakeMark size={size} />;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path d="M10 56V26l22-17 22 17v30z" fill="var(--color-mist)" />
      <rect x="24" y="30" width="16" height="16" rx="2" fill="var(--color-lamp)" />
      <path d="M32 30v16M24 38h16" stroke="var(--color-night)" strokeWidth="2.5" />
    </svg>
  );
}

// ---------------------------------------------------------------- report-type pictograms
// Signage: filled shapes on a coloured square, readable at a glance in fog.

/** A person wrapped in a blanket. */
export function BlanketsSign({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="7.5" r="4.5" fill="currentColor" />
      <path d="M6 29c0-10 3.5-15.5 10-15.5S26 19 26 29z" fill="currentColor" />
      <path
        d="M10.5 16.5L22 28"
        stroke="var(--sign-ground, #fff)"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A striped road barrier on two posts. */
export function BarrierSign({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect x="7" y="18" width="3" height="10" rx="1" fill="currentColor" />
      <rect x="22" y="18" width="3" height="10" rx="1" fill="currentColor" />
      <rect x="2" y="10" width="28" height="9" rx="1.5" fill="currentColor" />
      <path d="M8 10h4l-5 9H3zM17 10h4l-5 9h-4zM26 10h4l-5 9h-4z" fill="var(--sign-ground, #fff)" />
    </svg>
  );
}

export function HazardSign({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path d="M16 3.5L30 28H2z" fill="currentColor" />
      <rect x="14.5" y="12" width="3" height="8.5" rx="1" fill="var(--sign-ground, #fff)" />
      <rect x="14.5" y="22.5" width="3" height="3" rx="1" fill="var(--sign-ground, #fff)" />
    </svg>
  );
}

// ---------------------------------------------------------------- tab bar

/** Nearby: three houses on a street. */
export const StreetIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M2.5 20.5h19M4 20.5v-7l3.5-3 3.5 3v7M13 20.5V8.5h7v12" />
    <path d="M15.5 11.5h2M15.5 15h2" />
  </Stroke>
);

/** Missions: a small fire people gather around. */
export const FireIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M12 3.5c1 3 4.5 4.5 4.5 9a4.5 4.5 0 0 1-9 0c0-2 1-3.5 2-4.5.3 1.5 1 2.5 2 2.5 0-2.5-1-4.5.5-7z" />
    <path d="M4.5 20.5l15-3M19.5 20.5l-15-3" />
  </Stroke>
);

export const PlusIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M12 5v14M5 12h14" />
  </Stroke>
);

/** Home categories (what you can give): blanket, sweater, hot bowl, auto-rickshaw. */
export const BlanketIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M3 7.5c0-1.4 1.1-2.5 2.5-2.5h13c1.4 0 2.5 1.1 2.5 2.5V16H3z" />
    <path d="M3 16c0 1.7 1.3 3 3 3h12c1.7 0 3-1.3 3-3" />
    <path d="M7 9.5h10M7 12.5h7" />
  </Stroke>
);

export const SweaterIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M9 3.5c.6 1.3 1.7 2 3 2s2.4-.7 3-2l4.5 2 1.5 6-3 1V20.5H6V12.5l-3-1 1.5-6z" />
    <path d="M6 17h12" />
  </Stroke>
);

export const BowlIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M3 12h18c0 4.4-3.6 8-8 8h-2c-4.4 0-8-3.6-8-8z" />
    <path d="M9 3.5c-.8 1 .8 2 0 3.5M13 3.5c-.8 1 .8 2 0 3.5M17 3.5c-.8 1 .8 2 0 3.5" />
  </Stroke>
);

export const RideIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M4 16V9.5C4 7 6 5 8.5 5H14l4 5.5h1.5c.8 0 1.5.7 1.5 1.5V16" />
    <path d="M4 10.5h14" />
    <circle cx="7.5" cy="17" r="2" />
    <circle cx="17" cy="17" r="2" />
    <path d="M9.5 17h5.5" />
  </Stroke>
);

/** Sign out: a door with an arrow leaving it. */
export const SignOutIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
    <path d="M9 16l-4-4 4-4M5 12h11" />
  </Stroke>
);

/** Settings: a gear. */
export const GearIcon = (props: IconProps) => (
  <Stroke {...props}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </Stroke>
);

/** Wallet: a folded wallet with a clasp, for delivery fees and payouts. */
export const WalletIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M4 7.5C4 6.1 5.1 5 6.5 5H18v3" />
    <rect x="3.5" y="8" width="17" height="11" rx="2" />
    <path d="M20.5 12h-4a1.5 1.5 0 0 0 0 3h4" />
  </Stroke>
);

/** Bag: a delivery bag with a handle, for Orders (21 Dec). */
export const BagIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M5 8h14l-1.2 11.2a1.5 1.5 0 0 1-1.5 1.3H7.7a1.5 1.5 0 0 1-1.5-1.3L5 8z" />
    <path d="M9 10V6.5a3 3 0 0 1 6 0V10" />
  </Stroke>
);

/** Gift: a wrapped box with a bow, for coins and gifts. */
export const GiftIcon = (props: IconProps) => (
  <Stroke {...props}>
    <rect x="3.5" y="8.5" width="17" height="4" rx="1" />
    <path d="M5 12.5V20h14v-7.5M12 8.5V20" />
    <path d="M12 8.5C10.5 5 7 4.5 7 6.5S10 8.5 12 8.5ZM12 8.5c1.5-3.5 5-4 5-2s-3 2-5 2Z" />
  </Stroke>
);

/** People: two heads, for the volunteers a manager reviews. */
export const PeopleIcon = (props: IconProps) => (
  <Stroke {...props}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" />
    <circle cx="17" cy="9" r="2.5" />
    <path d="M17 14.5c2.5 0 4.2 1.6 4.6 4.5" />
  </Stroke>
);

/** Information: an i in a circle. */
export const InfoIcon = (props: IconProps) => (
  <Stroke {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </Stroke>
);

/** Arrow pointing right, for the winter theme's main buttons. */
export const ArrowRightIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Stroke>
);

/** Menu: three lines, to open and close the sidebar. */
export const MenuIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M4 6h16M4 12h16M4 18h16" />
  </Stroke>
);

/** Requests: a clipboard with two lines, for "my reports and offers". */
export const RequestsIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M9 4.5h6M8 4.5H6.5a1.5 1.5 0 0 0-1.5 1.5v13a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H16" />
    <path d="M9 3.5h6v2.5H9zM8.5 11h7M8.5 15h4.5" />
  </Stroke>
);

// ---------------------------------------------------------------- mission-type pictograms

/** Collect: a stack of folded blankets. */
export function CollectSign({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect x="5" y="20" width="22" height="7" rx="2" fill="currentColor" />
      <rect x="7" y="12.5" width="18" height="6.5" rx="2" fill="currentColor" />
      <rect x="9" y="5.5" width="14" height="6" rx="2" fill="currentColor" />
      <path
        d="M9 23.5h14M11 15.75h10"
        stroke="var(--sign-ground, #fff)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Cook: a pot with steam. */
export function CookSign({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path d="M6 15h20v6a6 6 0 0 1-6 6h-8a6 6 0 0 1-6-6z" fill="currentColor" />
      <rect x="3" y="15" width="26" height="3" rx="1.5" fill="currentColor" />
      <path
        d="M12 11c-1.5-1.5 1.5-3 0-5M16.5 11c-1.5-1.5 1.5-3 0-5M21 11c-1.5-1.5 1.5-3 0-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Visit: a house with its door open and the light on. */
export function VisitSign({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path d="M4 28V14L16 4l12 10v14z" fill="currentColor" />
      <rect x="13" y="18" width="6" height="10" rx="1" fill="var(--sign-ground, #fff)" />
      <rect x="20.5" y="15" width="4" height="4" rx="0.8" fill="var(--sign-ground, #fff)" />
    </svg>
  );
}

/** Gather: a Lohri fire with crossed logs. */
export function GatherSign({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path
        d="M16 3c1.5 4 6.5 6 6.5 12a6.5 6.5 0 0 1-13 0c0-3 1.5-5 3-6.5.4 2 1.4 3.5 2.8 3.5C15.3 8.5 14 6 16 3z"
        fill="currentColor"
      />
      <path
        d="M16 13c.7 2 2.8 3 2.8 5.5a2.8 2.8 0 0 1-5.6 0c0-1.5.8-2.3 1.5-3 .2.8.6 1.3 1.1 1.3 0-1.4-.4-2.4.2-3.8z"
        fill="var(--sign-ground, #fff)"
      />
      <path d="M4 29l24-5M28 29L4 24" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
