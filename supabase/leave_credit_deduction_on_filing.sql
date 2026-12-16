-- Leave credits: deduct on filing (not approval) + reset to 5 credits every Jan 1.
-- Run in the Supabase SQL editor right before deploying the matching code,
-- then run step 2 once more right after the deploy (it is safe to repeat).

-- 1. Track whether a request's days were taken off the balance, so reject/revoke
--    only refund what was actually deducted (requests filed before this change were not).
ALTER TABLE public.leave_requests
  ADD COLUMN IF NOT EXISTS credits_deducted boolean NOT NULL DEFAULT false;

-- 2. Approved requests were deducted at approval under the old flow.
UPDATE public.leave_requests
   SET credits_deducted = true
 WHERE status = 'approved'
   AND leave_type NOT IN ('Leave Without Pay', 'Holiday Leave')
   AND credits_deducted = false;

-- 3. Atomic balance change. Returns the new balance, or NULL when the deduction
--    would go below zero (and p_allow_negative is false) or the profile is missing.
CREATE OR REPLACE FUNCTION public.adjust_leave_credits(
  p_employee_id uuid,
  p_delta integer,
  p_allow_negative boolean DEFAULT false
) RETURNS integer
LANGUAGE sql
AS $$
  UPDATE public.profiles
     SET leave_credits = COALESCE(leave_credits, 0) + p_delta
   WHERE id = p_employee_id
     AND (p_allow_negative OR p_delta >= 0 OR COALESCE(leave_credits, 0) + p_delta >= 0)
  RETURNING leave_credits;
$$;

-- Server-only: called with the service role key, never from the browser.
REVOKE EXECUTE ON FUNCTION public.adjust_leave_credits(uuid, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_leave_credits(uuid, integer, boolean) TO service_role;

-- 4. Jan 1 reset: every employee's balance becomes 5, unused credits do not carry over.
--    Re-running cron.schedule with the same job name replaces the old +5 top-up job.
--    pg_cron runs in UTC: 16:00 Dec 31 UTC = 00:00 Jan 1 Asia/Manila.
CREATE EXTENSION IF NOT EXISTS pg_cron;

SELECT cron.schedule(
  'leave-credits-jan1',
  '0 16 31 12 *',
  $$UPDATE public.profiles SET leave_credits = 5$$
);
