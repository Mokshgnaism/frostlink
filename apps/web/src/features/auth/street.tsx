// The one orchestrated moment (DESIGN.md, principle 5): a street at night whose windows light
// one by one, like volunteers coming on duty. Plays once; reduced motion shows it lit.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface House {
  x: number;
  width: number;
  height: number;
  roof: 'flat' | 'peak';
}

const HOUSES: House[] = [
  { x: 0, width: 54, height: 58, roof: 'flat' },
  { x: 58, width: 40, height: 74, roof: 'peak' },
  { x: 102, width: 70, height: 92, roof: 'flat' },
  { x: 176, width: 44, height: 66, roof: 'peak' },
  { x: 224, width: 58, height: 84, roof: 'flat' },
  { x: 286, width: 38, height: 60, roof: 'peak' },
  { x: 328, width: 52, height: 76, roof: 'flat' },
];

const GROUND = 120;
const WINDOW = 9;

interface Window {
  key: string;
  x: number;
  y: number;
  lit: boolean;
  order: number;
}

/** Deterministic, so the street looks the same on every load. */
function windowsFor(houses: House[]): Window[] {
  const windows: Window[] = [];
  let seed = 7;
  const next = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  houses.forEach((house, houseIndex) => {
    const cols = Math.max(1, Math.floor((house.width - 10) / 16));
    const rows = Math.max(1, Math.floor((house.height - 20) / 18));
    const left = house.x + (house.width - (cols * 16 - 7)) / 2;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        windows.push({
          key: `${String(houseIndex)}-${String(row)}-${String(col)}`,
          x: left + col * 16,
          y: GROUND - house.height + 14 + row * 18,
          lit: next() < 0.42,
          order: next(),
        });
      }
    }
  });
  return windows;
}

const WINDOWS = windowsFor(HOUSES);

export function Street() {
  const { t } = useTranslation();
  const [started, setStarted] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => {
      setStarted(true);
    }, 250);
    return () => {
      window.clearTimeout(id);
    };
  }, []);

  return (
    <svg
      viewBox="0 0 380 128"
      preserveAspectRatio="xMidYMax meet"
      className="w-full"
      role="img"
      aria-label={t('signIn.streetLabel')}
    >
      {HOUSES.map((house) => (
        <path
          key={house.x}
          fill="var(--color-fog)"
          d={
            house.roof === 'peak'
              ? `M${String(house.x)} ${String(GROUND)}V${String(GROUND - house.height + 12)}l${String(
                  house.width / 2,
                )} -12l${String(house.width / 2)} 12V${String(GROUND)}z`
              : `M${String(house.x)} ${String(GROUND)}V${String(GROUND - house.height)}h${String(
                  house.width,
                )}V${String(GROUND)}z`
          }
        />
      ))}
      {WINDOWS.map((pane) => (
        <rect
          key={pane.key}
          className="street-window"
          x={pane.x}
          y={pane.y}
          width={WINDOW}
          height={WINDOW + 2}
          rx="1"
          data-lit={started && pane.lit ? 'true' : 'false'}
          style={{ animationDelay: `${String(Math.round(pane.order * 1600))}ms` }}
        />
      ))}
      <rect x="0" y={GROUND} width="380" height="8" fill="var(--color-mist)" />
    </svg>
  );
}
