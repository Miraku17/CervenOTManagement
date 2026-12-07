// Liquidation status of a cash advance, using the same rules as /api/liquidation/file:
// only approved support/reimbursement CAs get liquidated, and a rejected liquidation
// doesn't count (it can be re-filed).

export type LiquidationStatus = 'unliquidated' | 'in_progress' | 'liquidated';

/** Add to a cash_advances select. applyLiquidationFilter hides rejected liquidations from it. */
export const LIQUIDATION_EMBED = 'liquidations(id, status)';

const LIQUIDATABLE_TYPES = ['support', 'reimbursement'];

// shortcut: query typed as any because supabase-js builder generics don't survive a helper; fine for 2 callers
export function applyLiquidationFilter(query: any, filter: unknown): any {
  query = query.neq('liquidations.status', 'rejected');
  if (filter === 'unliquidated') {
    return query.eq('status', 'approved').in('type', LIQUIDATABLE_TYPES).is('liquidations', null);
  }
  if (filter === 'in_progress') {
    return query.in('liquidations.status', ['pending', 'level1_approved']).not('liquidations', 'is', null);
  }
  if (filter === 'liquidated') {
    return query.eq('liquidations.status', 'approved').not('liquidations', 'is', null);
  }
  return query;
}

/** null when the CA isn't one that gets liquidated (personal, or not approved). */
export function liquidationStatus(ca: {
  status: string;
  type: string;
  liquidations?: { status: string | null }[] | null;
}): LiquidationStatus | null {
  const liq = ca.liquidations?.[0];
  if (liq) return liq.status === 'approved' ? 'liquidated' : 'in_progress';
  if (ca.status === 'approved' && LIQUIDATABLE_TYPES.includes(ca.type)) return 'unliquidated';
  return null;
}
