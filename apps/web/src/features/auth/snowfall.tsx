// Sign-in backdrop: light snow drifting down behind the form. Plain white dots (no gradients,
// no canvas), placed from a fixed seed so every visit looks the same. Decorative only; with
// reduced motion the flakes stay still.

interface Flake {
  left: number;
  size: number;
  duration: number;
  delay: number;
  drift: number;
  opacity: number;
}

const COUNT = 48;

/** A tiny fixed-seed random, so the layout never changes between renders. */
function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

const FLAKES: Flake[] = (() => {
  const random = seeded(20261220);
  return Array.from({ length: COUNT }, () => {
    const near = random() > 0.7;
    return {
      left: random() * 100,
      size: near ? 3 + random() * 2.5 : 1.5 + random() * 1.5,
      duration: near ? 9 + random() * 5 : 14 + random() * 10,
      // Negative delays start each flake part-way down, so the sky is full on the first frame.
      delay: -random() * 24,
      drift: (random() - 0.5) * 60,
      opacity: near ? 0.75 : 0.35 + random() * 0.25,
    };
  });
})();

export function Snowfall({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 overflow-hidden ${className}`}
    >
      {FLAKES.map((flake, index) => (
        <span
          key={index}
          className="snowflake"
          style={{
            left: `${String(flake.left)}%`,
            width: flake.size,
            height: flake.size,
            opacity: flake.opacity,
            animationDuration: `${String(flake.duration)}s`,
            animationDelay: `${String(flake.delay)}s`,
            ['--drift' as string]: `${String(flake.drift)}px`,
          }}
        />
      ))}
    </div>
  );
}
