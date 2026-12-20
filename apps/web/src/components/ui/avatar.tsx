// A person's first initial in a circle. No photos of people in the feed (plan §4): names only.
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const initial = name.trim().charAt(0).toUpperCase() || '?';
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      className="sign grid shrink-0 place-items-center rounded-full bg-mist text-frost"
    >
      {initial}
    </span>
  );
}
