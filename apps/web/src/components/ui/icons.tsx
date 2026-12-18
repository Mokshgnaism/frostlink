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
