// Server-side checks for filing overtime (Dec 9 ERP enhancements, Overtime #2 and #5).
import { supabaseAdmin } from '@/lib/supabase-server';
import { PHILIPPINE_TZ, phDayStart, scheduledShiftWindow } from '@/lib/shiftWindow';
import { computeOvertime, otSpan, type OvertimeType } from '@/lib/overtimeRules';

const MIN = 60 * 1000;
const DAY_MS = 24 * 60 * MIN;
const MIN_DUTY_MINUTES = 9 * 60;

export interface OvertimeDay {
  holidayName: string | null;
  isRestDay: boolean;
  shift: { start: number; end: number } | null;
  clockIn: number | null; // earliest clock-in that day
  clockOut: number | null; // latest clock-out that day
  workedMinutes: number;
  hasOpenSession: boolean;
}

export const phTime = (ms: number) =>
  new Date(ms).toLocaleTimeString('en-US', { timeZone: PHILIPPINE_TZ, hour: 'numeric', minute: '2-digit' });

export async function loadOvertimeDay(userId: string, date: string): Promise<OvertimeDay> {
  if (!supabaseAdmin) throw new Error('Database connection not available');
  const [att, sched, hol] = await Promise.all([
    supabaseAdmin.from('attendance').select('time_in, time_out').eq('user_id', userId).eq('date', date),
    supabaseAdmin.from('working_schedules').select('shift_start, shift_end, is_rest_day').eq('employee_id', userId).eq('date', date).limit(1),
    supabaseAdmin.from('holidays').select('name').eq('date', date).is('deleted_at', null).limit(1),
  ]);
  for (const r of [att, sched, hol]) if (r.error) throw r.error;

  const sessions = (att.data || []).filter((a) => a.time_in);
  const closed = sessions.filter((a) => a.time_out).map((a) => ({ in: Date.parse(a.time_in!), out: Date.parse(a.time_out!) }));
  const schedule = sched.data?.[0];
  return {
    holidayName: hol.data?.[0]?.name ?? null,
    isRestDay: !!schedule?.is_rest_day,
    shift: scheduledShiftWindow(date, schedule),
    clockIn: closed.length ? Math.min(...closed.map((c) => c.in)) : null,
    clockOut: closed.length ? Math.max(...closed.map((c) => c.out)) : null,
    workedMinutes: Math.round(closed.reduce((sum, c) => sum + (c.out - c.in), 0) / MIN),
    hasOpenSession: sessions.some((a) => !a.time_out),
  };
}

export const suggestedOvertimeType = (day: OvertimeDay): OvertimeType =>
  day.holidayName ? 'holiday' : day.isRestDay ? 'rest_day' : 'regular';

/** null when the OT may be filed, otherwise the reason it can't (shown to the employee). */
export function overtimeFilingError(day: OvertimeDay, date: string, start: string, end: string, type: OvertimeType): string | null {
  if (computeOvertime(start, end).paidHours <= 0) return 'Overtime must be at least 15 minutes (after any meal break).';
  if (type === 'travel_time') return null; // approvers check travel time manually

  if (type === 'holiday' && !day.holidayName) return 'This date is not a holiday. Choose another OT type.';
  if (type === 'rest_day' && !day.isRestDay) return 'This date is not a rest day on your schedule. Choose another OT type.';
  if (type === 'regular' && day.holidayName) return `This date is a holiday (${day.holidayName}). File it as Holiday OT.`;
  if (type === 'regular' && day.isRestDay) return 'This date is your rest day. File it as Rest Day OT.';

  if (day.hasOpenSession) return 'You are still clocked in for this date. File overtime after you clock out.';
  if (day.clockIn === null || day.clockOut === null) return 'You have no completed clock-in and clock-out for this date. Overtime can be filed after you clock out.';

  // The OT date is the duty date: OT after midnight of a night shift is placed on the next day
  const span = otSpan(start, end);
  const placed = [0, DAY_MS]
    .map((offset) => ({ start: phDayStart(date) + offset + span.start * MIN, end: phDayStart(date) + offset + span.end * MIN }))
    .find((ot) => ot.start >= day.clockIn! && ot.end <= day.clockOut!);
  if (!placed) return `Overtime must be within your clock-in and clock-out for this date (${phTime(day.clockIn)} – ${phTime(day.clockOut)}).`;

  if (type === 'regular') {
    if (day.workedMinutes < MIN_DUTY_MINUTES) {
      return `Regular OT needs at least 9 hours clocked that day (you have ${Math.floor(day.workedMinutes / 60)}h ${day.workedMinutes % 60}m).`;
    }
    if (day.shift && placed.start < day.shift.end && placed.end > day.shift.start) {
      return `Overtime can't overlap your scheduled shift (${phTime(day.shift.start)} – ${phTime(day.shift.end)}).`;
    }
  }
  return null;
}
