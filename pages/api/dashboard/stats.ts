import type { NextApiResponse } from 'next';
import { supabaseAdmin as supabase } from '@/lib/supabase-server';
import { withAuth, AuthenticatedRequest } from '@/lib/apiAuth';
import { phDate } from '@/lib/shiftWindow';
import { findNoLogIn } from '@/lib/noLogIn';

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: `Method ${req.method} Not Allowed` });
  }

  if (!supabase) {
    console.error('Supabase admin client not initialized');
    return res.status(500).json({ error: 'Internal Server Error' });
  }

  try {
    const today = phDate(Date.now());
    const yesterday = phDate(Date.now() - 24 * 60 * 60 * 1000);

    // Attendance for yesterday and today (PH): a night shift started yesterday can still be open
    const { data: recentAttendance, error: todayError } = await supabase
      .from('attendance')
      .select('user_id, date, time_out')
      .in('date', [yesterday, today]);
    const todayAttendance = recentAttendance?.filter(a => a.date === today);

    if (todayError) throw todayError;

    // Get total employees (role = 'employee' or 'admin')
    const { count: totalEmployees, error: employeeError } = await supabase
      .from('profiles')
      .select('*', { count: 'exact', head: true })
      .in('role', ['employee', 'admin']);

    if (employeeError) throw employeeError;

    // Calculate today's stats
    // Count unique users who clocked in today (regardless of clock out status)
    const clockedInTodaySet = new Set(todayAttendance?.map(a => a.user_id) || []);
    const clockedInCount = clockedInTodaySet.size;

    // Not yet out: users with a session (started yesterday or today) without time_out
    const activeUserIds = new Set(
      recentAttendance?.filter(a => !a.time_out).map(a => a.user_id) || []
    );
    const activeNow = activeUserIds.size;
    const inactiveNow = (totalEmployees || 0) - activeNow;

    // Get this week's total hours
    const startOfWeek = new Date();
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
    const weekStart = startOfWeek.toISOString().split('T')[0];

    const { data: weekAttendance, error: weekError } = await supabase
      .from('attendance')
      .select('total_minutes')
      .gte('date', weekStart)
      .not('time_out', 'is', null);

    if (weekError) throw weekError;

    const totalMinutes = weekAttendance?.reduce((sum, record) => sum + (record.total_minutes || 0), 0) || 0;
    const totalHours = Math.round(totalMinutes / 60);

    // Count overtime requests this week
    const { count: overtimeRequests, error: overtimeError } = await supabase
      .from('overtime')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', weekStart);

    if (overtimeError) throw overtimeError;

    return res.status(200).json({
      stats: {
        totalEmployees: totalEmployees || 0,
        clockedInToday: clockedInCount,
        activeNow: activeNow,
        inactiveNow: inactiveNow,
        noLogIn: (await findNoLogIn()).length,
        overtimeRequests: overtimeRequests || 0,
        weeklyHours: totalHours,
      }
    });

  } catch (error: any) {
    console.error('Dashboard stats error:', error);
    return res.status(500).json({
      error: 'Failed to fetch dashboard statistics'
    });
  }
}

export default withAuth(handler);
