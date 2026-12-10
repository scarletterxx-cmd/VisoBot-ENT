/**
 * Formats a positive duration in milliseconds into a readable Turkish string.
 */
export function formatDurationTr(ms: number): string {
  const totalSeconds = Math.max(1, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} saat`);
  if (minutes > 0) parts.push(`${minutes} dakika`);
  if (hours === 0 && seconds > 0) parts.push(`${seconds} saniye`);
  return parts.join(' ');
}

/**
 * Formats a non-negative integer minute count into a concise Turkish duration string.
 */
export function formatMinutesTr(totalMinutes: number): string {
  const safe = Math.max(0, Math.floor(totalMinutes));
  const hours = Math.floor(safe / 60);
  const minutes = safe % 60;
  if (hours > 0 && minutes > 0) return `${hours} saat ${minutes} dakika`;
  if (hours > 0) return `${hours} saat`;
  return `${minutes} dakika`;
}

/**
 * Returns `YYYY-MM-DD` for {@link timestampMs} in the given IANA {@link timeZone}.
 */
export function getCalendarDay(timestampMs: number, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date(timestampMs));
}

/**
 * Returns the previous calendar day (`YYYY-MM-DD`) relative to a `YYYY-MM-DD` string.
 */
export function getPreviousCalendarDay(dayString: string): string {
  const [year, month, day] = dayString.split('-').map(Number);
  const utc = Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) - 1);
  return new Date(utc).toISOString().slice(0, 10);
}

/**
 * Computes approximate milliseconds remaining until the calendar day changes in {@link timeZone}.
 */
export function msUntilNextDay(timestampMs: number, timeZone: string): number {
  const currentDay = getCalendarDay(timestampMs, timeZone);
  // Step forward in 15-minute increments up to 25 hours, then refine to 1-minute resolution.
  let probe = timestampMs + 60_000;
  const maxProbe = timestampMs + 25 * 60 * 60 * 1000;

  while (probe < maxProbe && getCalendarDay(probe, timeZone) === currentDay) {
    probe += 15 * 60_000;
  }

  let low = Math.max(timestampMs, probe - 15 * 60_000);
  let high = probe;
  while (high - low > 60_000) {
    const mid = Math.floor((low + high) / 2);
    if (getCalendarDay(mid, timeZone) === currentDay) {
      low = mid;
    } else {
      high = mid;
    }
  }

  return Math.max(60_000, high - timestampMs);
}

/**
 * Computes ISO-8601 week key (`YYYY-Www`) and local weekday/hour/minute in {@link timeZone}.
 * `weekday`: 0 = Sunday, 1 = Monday, ..., 6 = Saturday.
 */
export function getZonedWeekContext(
  timestampMs: number,
  timeZone: string,
): { weekKey: string; weekday: number; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(timestampMs));

  const num = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const year = num('year');
  const month = num('month');
  const day = num('day');
  const hour = num('hour');
  const minute = num('minute');

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  const weekday = utcDate.getUTCDay(); // 0=Sun..6=Sat

  // ISO week number calculation (Monday = 1..Sunday = 7)
  const isoDay = weekday === 0 ? 7 : weekday;
  const thursday = new Date(Date.UTC(year, month - 1, day + (4 - isoDay)));
  const isoYear = thursday.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);

  return {
    weekKey: `${isoYear}-W${String(weekNo).padStart(2, '0')}`,
    weekday,
    hour,
    minute,
  };
}
