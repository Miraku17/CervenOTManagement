-- Fix: /api/liquidation/get timing out (Postgres 57014).
-- Without these, the newest-first page sorts every liquidation and scans
-- liquidation_items/attachments once per liquidation. Safe to re-run.
CREATE INDEX IF NOT EXISTS idx_liquidations_created_at ON public.liquidations (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_liquidation_items_liquidation_id ON public.liquidation_items (liquidation_id, expense_date);
CREATE INDEX IF NOT EXISTS idx_liquidation_attachments_liquidation_id ON public.liquidation_attachments (liquidation_id);
CREATE INDEX IF NOT EXISTS idx_liquidation_attachments_liquidation_item_id ON public.liquidation_attachments (liquidation_item_id);
