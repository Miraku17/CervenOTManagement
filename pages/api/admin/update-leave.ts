import type { NextApiResponse } from 'next';
import { supabaseAdmin } from '@/lib/supabase-server';
import { differenceInDays, parseISO } from 'date-fns';
import { withAuth, type AuthenticatedRequest } from '@/lib/apiAuth';
import { userHasPermission } from '@/lib/permissions';

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST']);
    return res.status(405).json({ error: `Method ${req.method} Not Allowed` });
  }

  const { id, action, adminId, reviewerComment } = req.body;

  if (!id || !action || !adminId) {
    return res.status(400).json({ error: 'Missing required fields (id, action, adminId).' });
  }

  if (action !== 'approve' && action !== 'reject') {
    return res.status(400).json({ error: 'Invalid action. Must be "approve" or "reject".' });
  }

  const newStatus = action === 'approve' ? 'approved' : 'rejected';
  const now = new Date().toISOString();

  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Supabase admin client not available' });
  }

  try {
    // Check if user has approve_leave permission
    const hasPermission = await userHasPermission(req.user?.id || '', 'approve_leave');

    if (!hasPermission) {
      return res.status(403).json({
        error: 'Forbidden: You do not have permission to approve/reject leave requests'
      });
    }

    // 1. Fetch the leave request first to get employee_id and duration
    const { data: request, error: fetchError } = await supabaseAdmin
      .from('leave_requests')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchError || !request) {
      throw new Error('Leave request not found.');
    }

    if (request.status !== 'pending') {
      return res.status(400).json({ error: 'Request is already processed.' });
    }

    // 2. Credits are deducted on filing: refund on reject. Requests filed before that
    //    change (credits_deducted = false) are still deducted here on approval.
    const deductible = request.leave_type !== 'Leave Without Pay' && request.leave_type !== 'Holiday Leave';
    const duration = differenceInDays(parseISO(request.end_date), parseISO(request.start_date)) + 1;
    let delta = 0;
    if (newStatus === 'rejected' && request.credits_deducted) delta = duration;
    if (newStatus === 'approved' && deductible && !request.credits_deducted) delta = -duration;

    if (delta !== 0) {
      const { error: adjustError } = await supabaseAdmin.rpc('adjust_leave_credits', {
        p_employee_id: request.employee_id,
        p_delta: delta,
        p_allow_negative: true, // old approval flow never blocked on balance
      });

      if (adjustError) throw adjustError;
    }

    // 3. Update the leave request status
    const updatePayload: any = {
      status: newStatus,
      reviewer_id: adminId,
      reviewed_at: now,
      credits_deducted: newStatus === 'approved' && deductible,
    };

    if (reviewerComment) {
      updatePayload.reviewer_comment = reviewerComment;
    }

    const { data: updatedRequest, error: updateError } = await supabaseAdmin
      .from('leave_requests')
      .update(updatePayload)
      .eq('id', id)
      .select()
      .single();

    if (updateError) {
      throw updateError;
    }

    return res.status(200).json({ message: `Leave request ${newStatus}`, data: updatedRequest });

  } catch (error: any) {
    console.error('Error updating leave request:', error);
    return res.status(500).json({ error: error.message || 'An unexpected error occurred.' });
  }
}

export default withAuth(handler, { requireRole: 'admin' });