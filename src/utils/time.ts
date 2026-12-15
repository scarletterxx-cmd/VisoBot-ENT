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

const TR_MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
] as const;

/**
 * Returns the UTC Date representing Monday 00:00:00 of an ISO-8601 week key (`YYYY-Www`).
 */
export function getIsoWeekMondayUtc(weekKey: string): Date | null {
  const match = /^(\d{4})-W(\d{2})$/.exec(weekKey.trim());
  if (!match) return null;
  const isoYear = Number(match[1]);
  const weekNo = Number(match[2]);
  if (!Number.isFinite(isoYear) || !Number.isFinite(weekNo) || weekNo < 1 || weekNo > 53) {
    return null;
  }

  // Jan 4 is always in ISO week 1
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4IsoDay = jan4.getUTCDay() === 0 ? 7 : jan4.getUTCDay();
  const week1Monday = Date.UTC(isoYear, 0, 4 - (jan4IsoDay - 1));
  return new Date(week1Monday + (weekNo - 1) * 7 * 86_400_000);
}

/**
 * Returns the 7 calendar day keys (`YYYY-MM-DD`, Monday..Sunday) for an ISO week key (`YYYY-Www`).
 */
export function getWeekCalendarDays(weekKey: string): string[] {
  const monday = getIsoWeekMondayUtc(weekKey);
  if (!monday) return [];
  const days: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(monday.getTime() + i * 86_400_000);
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

/**
 * Returns the previous ISO week key (`YYYY-Www`) before the given weekKey.
 */
export function getPreviousWeekKey(weekKey: string): string | null {
  const monday = getIsoWeekMondayUtc(weekKey);
  if (!monday) return null;
  const prevThursday = new Date(monday.getTime() - 4 * 86_400_000);
  const isoYear = prevThursday.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((prevThursday.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Formats an ISO week key (`2026-W51`) into a human-friendly Turkish date range
 * such as `14–20 Aralık 2026` or `28 Aralık 2026 – 3 Ocak 2027`.
 */
export function formatWeekRangeTr(weekKey: string): string {
  const monday = getIsoWeekMondayUtc(weekKey);
  if (!monday) return weekKey;
  const sunday = new Date(monday.getTime() + 6 * 86_400_000);

  const mDay = monday.getUTCDate();
  const mMonth = TR_MONTHS[monday.getUTCMonth()] ?? '';
  const mYear = monday.getUTCFullYear();

  const sDay = sunday.getUTCDate();
  const sMonth = TR_MONTHS[sunday.getUTCMonth()] ?? '';
  const sYear = sunday.getUTCFullYear();

  if (mYear === sYear && mMonth === sMonth) {
    return `${mDay}–${sDay} ${mMonth} ${mYear}`;
  }
  if (mYear === sYear) {
    return `${mDay} ${mMonth} – ${sDay} ${sMonth} ${mYear}`;
  }
  return `${mDay} ${mMonth} ${mYear} – ${sDay} ${sMonth} ${sYear}`;
}
