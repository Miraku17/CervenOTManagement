import type { NextApiResponse } from 'next';
import { withAuth, AuthenticatedRequest } from '@/lib/apiAuth';
import { findNoLogIn } from '@/lib/noLogIn';

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: `Method ${req.method} Not Allowed` });
  }
  try {
    const employees = await findNoLogIn();
    return res.status(200).json({ employees, count: employees.length });
  } catch (error) {
    console.error('No log in error:', error);
    return res.status(500).json({ error: 'Failed to fetch employees with no log in' });
  }
}

export default withAuth(handler, { requireRole: 'admin' });
