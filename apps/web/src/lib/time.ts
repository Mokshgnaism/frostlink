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
