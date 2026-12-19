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
