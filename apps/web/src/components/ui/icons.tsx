// Icons drawn for FrostLink (DESIGN.md): 24 px grid, 2 px round strokes, no icon library.
import type { ReactNode, SVGProps } from 'react';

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

/** The lit window: the FrostLink mark. */
export function WindowMark({ size = 28 }: { size?: number }) {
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
