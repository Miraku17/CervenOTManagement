import type { NextApiResponse } from 'next';
import { withAuth, type AuthenticatedRequest } from '@/lib/apiAuth';
import { loadOvertimeDay, phTime, suggestedOvertimeType } from '@/lib/overtimeFiling';

// What the OT filing form needs about the signed-in employee's own day: holiday, rest day,
// shift and clock-in/out, so it can pre-select the OT type and show the limits.
async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: `Method ${req.method} Not Allowed` });
  }
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  const { date } = req.query;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
  }

  try {
    const day = await loadOvertimeDay(userId, date);
    return res.status(200).json({
      holidayName: day.holidayName,
      isRestDay: day.isRestDay,
      shift: day.shift ? `${phTime(day.shift.start)} – ${phTime(day.shift.end)}` : null,
      clocked: day.clockIn !== null && day.clockOut !== null ? `${phTime(day.clockIn)} – ${phTime(day.clockOut)}` : null,
      workedMinutes: day.workedMinutes,
      hasOpenSession: day.hasOpenSession,
      suggestedType: suggestedOvertimeType(day),
    });
  } catch (error: any) {
    console.error('Overtime day-info error:', error);
    return res.status(500).json({ error: error.message || 'Failed to load day info' });
  }
}

export default withAuth(handler);
