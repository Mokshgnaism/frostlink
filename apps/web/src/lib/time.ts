// Times are stored in UTC and shown in IST (QUA-5).
const IST = 'Asia/Kolkata';

const timeFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST,
  hour: 'numeric',
  minute: '2-digit',
});
const dateFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function formatTime(iso: string): string {
  return timeFormat.format(new Date(iso));
}

export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

/** Hour of the day in IST, for the greeting. */
export function istHour(now = new Date()): number {
  return Number(
    new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour: 'numeric', hourCycle: 'h23' }).format(
      now,
    ),
  );
}

const whenFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

/** A mission's start, e.g. "Sat, 26 Dec, 4:30 pm". */
export function formatWhen(iso: string): string {
  return whenFormat.format(new Date(iso));
}

/** An IST date ("2026-12-26") and time ("16:30") from a form, as a UTC instant. */
export function istToIso(date: string, time: string): string | undefined {
  if (!date || !time) return undefined;
  const instant = new Date(`${date}T${time}:00+05:30`);
  return Number.isNaN(instant.getTime()) ? undefined : instant.toISOString();
}

const ago = new Intl.RelativeTimeFormat('en-IN', { numeric: 'auto' });
const AGO_STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

/** How long ago, for feed posts: "5 minutes ago", "yesterday". Upcoming times read "in 2 days". */
export function formatAgo(iso: string, now = Date.now()): string {
  const seconds = Math.round((Date.parse(iso) - now) / 1000);
  for (const [unit, size] of AGO_STEPS) {
    if (Math.abs(seconds) >= size) return ago.format(Math.round(seconds / size), unit);
  }
  return ago.format(0, 'minute');
}
