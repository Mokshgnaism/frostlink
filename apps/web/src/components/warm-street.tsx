// The Warm Street (MIS-4; plan §2): a row of houses at night. Windows stand for the goal, and
// one lights for each confirmed share of it, so the whole street glows when the goal is met.
// No leaderboard: people light something together. Each mission gets its own street (seeded
// by its ID), and newly lit windows flare once, which is the only motion here.
import { useEffect, useRef } from 'react';

interface House {
  x: number;
  width: number;
  height: number;
  roof: 'flat' | 'peak';
}

const FULL = {
  width: 380,
  ground: 132,
  window: 8,
  pitchX: 13,
  pitchY: 15,
  houses: [
    { x: 0, width: 50, height: 62, roof: 'flat' },
    { x: 54, width: 40, height: 80, roof: 'peak' },
    { x: 98, width: 66, height: 104, roof: 'flat' },
    { x: 168, width: 44, height: 70, roof: 'peak' },
    { x: 216, width: 60, height: 92, roof: 'flat' },
    { x: 280, width: 40, height: 64, roof: 'peak' },
    { x: 324, width: 56, height: 84, roof: 'flat' },
  ] as House[],
};

const STRIP = {
  width: 380,
  ground: 40,
  window: 6,
  pitchX: 11,
  pitchY: 11,
  houses: [
    { x: 0, width: 46, height: 26, roof: 'flat' },
    { x: 50, width: 30, height: 34, roof: 'peak' },
    { x: 84, width: 58, height: 30, roof: 'flat' },
    { x: 146, width: 34, height: 36, roof: 'peak' },
    { x: 184, width: 52, height: 28, roof: 'flat' },
    { x: 240, width: 30, height: 34, roof: 'peak' },
    { x: 274, width: 56, height: 30, roof: 'flat' },
    { x: 334, width: 46, height: 26, roof: 'flat' },
  ] as House[],
};

type Layout = typeof FULL;

interface Slot {
  key: string;
  x: number;
  y: number;
}

function slotsFor(layout: Layout): Slot[] {
  const slots: Slot[] = [];
  layout.houses.forEach((house, houseIndex) => {
    const cols = Math.max(1, Math.floor((house.width - 8) / layout.pitchX));
    const rows = Math.max(1, Math.floor((house.height - 14) / layout.pitchY));
    const left =
      house.x + (house.width - (cols * layout.pitchX - (layout.pitchX - layout.window))) / 2;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        slots.push({
          key: `${String(houseIndex)}-${String(row)}-${String(col)}`,
          x: left + col * layout.pitchX,
          y: layout.ground - house.height + 10 + row * layout.pitchY,
        });
      }
    }
  });
  return slots;
}

const FULL_SLOTS = slotsFor(FULL);
const STRIP_SLOTS = slotsFor(STRIP);

/** A deterministic shuffle, so the same mission always lights the same windows in order. */
function shuffled<T>(items: T[], seedText: string): T[] {
  let seed = 0;
  for (const char of seedText) seed = (seed * 31 + char.charCodeAt(0)) % 233280;
  const next = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(next() * (index + 1));
    [result[index], result[other]] = [result[other] as T, result[index] as T];
  }
  return result;
}

function roofPath(house: House, ground: number): string {
  const top = ground - house.height;
  const right = house.x + house.width;
  if (house.roof === 'flat')
    return `M${String(house.x)} ${String(ground)}V${String(top)}H${String(right)}V${String(ground)}Z`;
  const eave = top + Math.min(14, house.height / 4);
  const mid = house.x + house.width / 2;
  return `M${String(house.x)} ${String(ground)}V${String(eave)}L${String(mid)} ${String(top)}L${String(right)} ${String(eave)}V${String(ground)}Z`;
}

export function WarmStreet({
  seed,
  goal,
  confirmed,
  variant = 'full',
  label,
}: {
  seed: string;
  goal: number;
  confirmed: number;
  variant?: 'full' | 'strip';
  /** Read by screen readers instead of the drawing, e.g. "12 of 40 items confirmed". */
  label: string;
}) {
  const layout = variant === 'full' ? FULL : STRIP;
  const allSlots = variant === 'full' ? FULL_SLOTS : STRIP_SLOTS;
  // One window per unit of the goal while it fits; bigger goals share windows evenly.
  const windowCount = Math.max(1, Math.min(goal, allSlots.length));
  const windows = shuffled(allSlots, seed).slice(0, windowCount);
  const litCount = Math.min(
    windowCount,
    Math.floor((Math.min(confirmed, goal) / goal) * windowCount),
  );
  const complete = confirmed >= goal;

  // Windows lit since the last render flare once (motion that answers a confirmation).
  const previousLit = useRef(litCount);
  const flareFrom = previousLit.current;
  useEffect(() => {
    previousLit.current = litCount;
  }, [litCount]);

  const height = layout.ground + (variant === 'full' ? 10 : 4);
  return (
    <svg
      viewBox={`0 0 ${String(layout.width)} ${String(height)}`}
      preserveAspectRatio="xMidYMax meet"
      className="block w-full"
      role="img"
      aria-label={label}
    >
      {layout.houses.map((house) => (
        <path key={house.x} d={roofPath(house, layout.ground)} fill="var(--color-fog)" />
      ))}
      {windows.map((slot, index) => {
        const lit = index < litCount;
        const flare = lit && index >= flareFrom;
        return (
          <rect
            key={slot.key}
            x={slot.x}
            y={slot.y}
            width={layout.window}
            height={layout.window}
            rx="1.2"
            className={flare ? 'window-flare' : undefined}
            fill={lit ? 'var(--color-lamp)' : 'var(--color-night)'}
            stroke={lit ? 'none' : 'var(--color-mist)'}
            strokeWidth="1"
          />
        );
      })}
      <rect
        x="0"
        y={layout.ground}
        width={layout.width}
        height={height - layout.ground}
        // The goal met: the street's ground glows lamp-warm, the only change besides windows.
        fill={complete ? 'var(--color-lamp)' : 'var(--color-mist)'}
      />
    </svg>
  );
}
