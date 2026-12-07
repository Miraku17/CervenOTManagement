import { fromZonedTime } from 'date-fns-tz';

export const PHILIPPINE_TZ = 'Asia/Manila';

/** Midnight of a PH date (YYYY-MM-DD) as epoch ms. */
export const phDayStart = (date: string) => fromZonedTime(`${date}T00:00:00`, PHILIPPINE_TZ).getTime();

// Scheduled shift for a PH date as epoch ms; an end at or before the start means it ends the next day.
// null for rest days and days without shift times.
export function scheduledShiftWindow(
  date: string,
  schedule?: { is_rest_day?: boolean | null; shift_start?: string | null; shift_end?: string | null } | null
): { start: number; end: number } | null {
  if (!schedule || schedule.is_rest_day || !schedule.shift_start || !schedule.shift_end) return null;
  const start = fromZonedTime(`${date}T${schedule.shift_start}`, PHILIPPINE_TZ).getTime();
  let end = fromZonedTime(`${date}T${schedule.shift_end}`, PHILIPPINE_TZ).getTime();
  if (end <= start) end += 24 * 60 * 60 * 1000; // PH has no DST, so a day is always 24h
  return { start, end };
}

/** PH calendar date (YYYY-MM-DD) of an instant. */
export const phDate = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: PHILIPPINE_TZ });
