// Employees whose scheduled shift has started but who haven't clocked in (admin dashboard "No Log In").
// Rest days, approved leave and holidays don't count, same as the DTR's LWOP rule. No schedule = not checked.
import { supabaseAdmin } from '@/lib/supabase-server';
import { phDate, phDayStart, scheduledShiftWindow } from '@/lib/shiftWindow';
import { phTime } from '@/lib/overtimeFiling';

const HOUR = 60 * 60 * 1000;
const EARLY_CLOCK_IN = 4 * HOUR; // a clock-in up to 4h before the shift counts for it

export interface NoLogInEmployee {
  id: string;
  employeeName: string;
  email: string;
  employeeId: string;
  position: string;
  avatarSeed: string;
  shiftLabel: string;
}

export async function findNoLogIn(now = Date.now()): Promise<NoLogInEmployee[]> {
  if (!supabaseAdmin) throw new Error('Database connection not available');
  const today = phDate(now);
  const yesterday = phDate(now - 24 * HOUR); // a night shift from yesterday may still be running
  const dates = [yesterday, today];

  const [profiles, schedules, attendance, leaves, holidays] = await Promise.all([
    supabaseAdmin.from('profiles').select('id, first_name, last_name, email, employee_id, positions(name)')
      .in('role', ['employee', 'admin']).eq('status', 'active'),
    supabaseAdmin.from('working_schedules').select('employee_id, date, shift_start, shift_end, is_rest_day').in('date', dates),
    supabaseAdmin.from('attendance').select('user_id, time_in')
      .gte('time_in', new Date(phDayStart(yesterday) - EARLY_CLOCK_IN).toISOString()),
    supabaseAdmin.from('leave_requests').select('employee_id, start_date, end_date')
      .eq('status', 'approved').lte('start_date', today).gte('end_date', yesterday),
    supabaseAdmin.from('holidays').select('date').in('date', dates).is('deleted_at', null),
  ]);
  for (const r of [profiles, schedules, attendance, leaves, holidays]) if (r.error) throw r.error;

  const profileById = new Map((profiles.data || []).map((p: any) => [p.id, p]));
  const holidayDates = new Set((holidays.data || []).map((h) => h.date));
  const result = new Map<string, NoLogInEmployee>();

  for (const s of schedules.data || []) {
    const p: any = profileById.get(s.employee_id);
    const shift = scheduledShiftWindow(s.date, s);
    if (!p || !shift || shift.start > now || holidayDates.has(s.date)) continue;
    if (s.date === yesterday && now >= shift.end) continue; // yesterday's shift is over
    const onLeave = (leaves.data || []).some((l) => l.employee_id === s.employee_id && l.start_date <= s.date && l.end_date >= s.date);
    const clockedIn = (attendance.data || []).some((a) => {
      const t = Date.parse(a.time_in);
      return a.user_id === s.employee_id && t >= shift.start - EARLY_CLOCK_IN && t < shift.end;
    });
    if (onLeave || clockedIn || result.has(p.id)) continue;
    result.set(p.id, {
      id: p.id,
      employeeName: [p.last_name, p.first_name].filter(Boolean).join(', '),
      email: p.email,
      employeeId: p.employee_id || 'N/A',
      position: p.positions?.name || 'N/A',
      avatarSeed: `${p.first_name}+${p.last_name}`,
      shiftLabel: `${phTime(shift.start)} – ${phTime(shift.end)}`,
    });
  }
  return [...result.values()].sort((a, b) => a.employeeName.localeCompare(b.employeeName));
}
