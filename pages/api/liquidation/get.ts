import type { NextApiResponse } from 'next';
import { supabaseAdmin } from '@/lib/supabase-server';
import { withAuth, AuthenticatedRequest } from '@/lib/apiAuth';
import { userHasPermission } from '@/lib/permissions';
import { findProfileIdsByName } from '@/lib/profileSearch';

interface LiquidationQueryParams {
  page?: string;
  limit?: string;
  status?: string;
  search?: string;
}

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: `Method ${req.method} Not Allowed` });
  }

  try {
    if (!supabaseAdmin) {
      throw new Error('Database connection not available');
    }

    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'User not authenticated' });
    }

    // Check if user has any liquidation permission
    const canManage = await userHasPermission(userId, 'manage_liquidation');
    const canApprove = await userHasPermission(userId, 'approve_liquidations');
    const canApproveLevel1 = await userHasPermission(userId, 'approve_liquidations_level1');
    const canApproveLevel2 = await userHasPermission(userId, 'approve_liquidations_level2');

    if (!canManage && !canApprove && !canApproveLevel1 && !canApproveLevel2) {
      return res.status(403).json({
        error: 'Forbidden: You do not have permission to view liquidations',
      });
    }

    // Get current user's position to check if they can view HR and Accounting liquidations
    const { data: currentUserProfile } = await supabaseAdmin
      .from('profiles')
      .select(`
        position_id,
        positions:position_id (name)
      `)
      .eq('id', userId)
      .single();

    const currentUserPosition = (currentUserProfile?.positions as any)?.name || '';
    const isManagingDirector = currentUserPosition.toLowerCase().includes('managing director');
    const isOperationsManager = currentUserPosition === 'Operations Manager';
    const isHR = currentUserPosition === 'HR';
    const isAccounting = currentUserPosition === 'Accounting';

    console.log('Liquidation Get - User position:', currentUserPosition, 'Is Managing Director:', isManagingDirector);

    // Get confidential position IDs to filter requests
    // MD, Operations Manager, Accounting: sees all
    // HR: sees all except Managing Director and Operations Manager
    // Others: cannot see HR, Accounting liquidations
    let confidentialUserIds: string[] = [];
    let positionsToExclude: string[] = [];

    if (isManagingDirector || isOperationsManager || isAccounting) {
      positionsToExclude = [];
    } else if (isHR) {
      positionsToExclude = ['Managing Director', 'Operations Manager'];
    } else {
      positionsToExclude = ['HR', 'Accounting'];
    }

    if (positionsToExclude.length > 0) {
      const orFilter = positionsToExclude.map(n => `name.eq.${n}`).join(',');
      const { data: confidentialPositions } = await supabaseAdmin
        .from('positions')
        .select('id')
        .or(orFilter);

      if (confidentialPositions && confidentialPositions.length > 0) {
        const positionIds = confidentialPositions.map(p => p.id);

        const { data: confidentialUsers } = await supabaseAdmin
          .from('profiles')
          .select('id')
          .in('position_id', positionIds);

        confidentialUserIds = (confidentialUsers || []).map(u => u.id);
        console.log('Liquidation Get - Confidential user IDs to exclude:', confidentialUserIds);
      }
    }

    // Get query parameters
    const { page = '1', limit = '20', status, search }: LiquidationQueryParams = req.query;
    const pageNum = parseInt(page as string, 10);
    const limitNum = parseInt(limit as string, 10);
    const offset = (pageNum - 1) * limitNum;

    // Build query - fetch liquidations without profiles join
    let query = supabaseAdmin
      .from('liquidations')
      .select(
        `
        *,
        cash_advances (
          id,
          amount,
          date_requested,
          type
        ),
        stores (
          id,
          store_code,
          store_name
        ),
        tickets (
          id,
          rcc_reference_number
        ),
        liquidation_items (
          id,
          expense_date,
          from_destination,
          to_destination,
          ticket_id,
          jeep,
          bus,
          fx_van,
          gas,
          toll,
          meals,
          lodging,
          tools,
          supplies,
          mobility_transport,
          others,
          total,
          remarks,
          tickets (
            id,
            rcc_reference_number
          ),
          liquidation_item_attachments:liquidation_attachments!liquidation_item_id (
            id,
            file_name,
            file_path,
            file_type,
            file_size,
            created_at,
            liquidation_item_id
          )
        ),
        liquidation_attachments!liquidation_id (
          id,
          file_name,
          file_path,
          file_type,
          file_size,
          created_at,
          liquidation_item_id
        )
      `,
        { count: 'exact' }
      )
      .order('created_at', { ascending: false })
      .order('expense_date', { referencedTable: 'liquidation_items', ascending: true });

    // Apply status filter
    if (status && status !== 'all') {
      query = query.eq('status', status);
    }

    // Employee name search
    if (search && search.trim()) {
      const matchingIds = await findProfileIdsByName(search);
      if (matchingIds.length === 0) {
        return res.status(200).json({
          liquidations: [],
          pagination: { total: 0, page: pageNum, limit: limitNum, totalPages: 0 },
        });
      }
      query = query.in('user_id', matchingIds);
    }

    // Filter out confidential liquidations based on user's position
    if (confidentialUserIds.length > 0) {
      query = query.filter('user_id', 'not.in', `(${confidentialUserIds.join(',')})`);
      console.log('Liquidation Get - Applied filter to exclude confidential requests:', positionsToExclude);
    }

    // Apply pagination
    query = query.range(offset, offset + limitNum - 1);

    const { data: liquidations, error, count } = await query;

    if (error) {
      console.error('Error fetching liquidations:', error);
      throw error;
    }

    // Fetch profiles for the user_ids and all approver fields (since they reference auth.users, not profiles)
    const userIds = [...new Set(liquidations?.map((l) => l.user_id).filter(Boolean) || [])];
    const approverIds = [...new Set(liquidations?.map((l) => l.approved_by).filter(Boolean) || [])];
    const level1ApproverIds = [...new Set(liquidations?.map((l) => l.level1_approved_by).filter(Boolean) || [])];
    const level2ApproverIds = [...new Set(liquidations?.map((l) => l.level2_approved_by).filter(Boolean) || [])];
    const allProfileIds = [...new Set([...userIds, ...approverIds, ...level1ApproverIds, ...level2ApproverIds])];

    let profilesMap: Record<string, any> = {};
    if (allProfileIds.length > 0) {
      const { data: profiles } = await supabaseAdmin
        .from('profiles')
        .select(`
          id,
          first_name,
          last_name,
          email,
          employee_id,
          position_id,
          positions:position_id (
            name
          )
        `)
        .in('id', allProfileIds);

      if (profiles) {
        profilesMap = profiles.reduce((acc, profile) => {
          acc[profile.id] = profile;
          return acc;
        }, {} as Record<string, any>);
      }
    }

    // Attach profiles to liquidations
    const liquidationsWithProfiles = liquidations?.map((liq) => ({
      ...liq,
      profiles: liq.user_id ? profilesMap[liq.user_id] || null : null,
      approver: liq.approved_by ? profilesMap[liq.approved_by] || null : null,
      level1_approver: liq.level1_approved_by ? profilesMap[liq.level1_approved_by] || null : null,
      level2_approver: liq.level2_approved_by ? profilesMap[liq.level2_approved_by] || null : null,
    })) || [];

    return res.status(200).json({
      liquidations: liquidationsWithProfiles,
      pagination: {
        total: count || 0,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil((count || 0) / limitNum),
      },
    });
  } catch (error: unknown) {
    console.error('Get liquidations error:', error);
    const errorMessage =
      error instanceof Error ? error.message : 'Failed to fetch liquidations';
    return res.status(500).json({
      error: errorMessage,
    });
  }
}

export default withAuth(handler);
