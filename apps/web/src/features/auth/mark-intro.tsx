// The FrostLink mark (same drawing as WindowMark), built once on the sign-in screen: the house
// rises out of the dark, its window lights, then the window bars draw in. Plays once.
import { SnowflakeMark } from '../../components/ui/icons.tsx';
import { WINTER } from '../../theme.ts';

export function MarkIntro({ size = 72 }: { size?: number }) {
  // Winter theme: the snowflake turns in once instead.
  if (WINTER) {
    return (
      <span className="flake-intro inline-block">
        <SnowflakeMark size={size} />
      </span>
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      className="mark-intro"
    >
      <path className="mark-house" d="M10 56V26l22-17 22 17v30z" fill="var(--color-mist)" />
      <rect
        className="mark-window"
        x="24"
        y="30"
        width="16"
        height="16"
        rx="2"
        fill="var(--color-lamp)"
      />
      <path
        className="mark-bars"
        d="M32 30v16M24 38h16"
        stroke="var(--color-night)"
        strokeWidth="2.5"
        pathLength={1}
      />
    </svg>
  );
}
