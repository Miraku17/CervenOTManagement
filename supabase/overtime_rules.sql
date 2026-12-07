-- Overtime rules (Dec 9 ERP enhancements, Overtime #1–5).
-- Run once in the Supabase SQL editor BEFORE deploying the code that writes these columns.
-- Existing requests keep their hours: type Regular, meal break and night diff left blank.

ALTER TABLE public.overtime_v2
  ADD COLUMN IF NOT EXISTS ot_type text NOT NULL DEFAULT 'regular',
  ADD COLUMN IF NOT EXISTS meal_break_minutes integer,
  ADD COLUMN IF NOT EXISTS night_diff_hours numeric;

DO $$
BEGIN
  ALTER TABLE public.overtime_v2
    ADD CONSTRAINT overtime_v2_ot_type_check CHECK (ot_type IN ('regular', 'holiday', 'rest_day', 'travel_time'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

COMMENT ON COLUMN public.overtime_v2.total_hours IS 'Paid OT hours: after meal break, rounded down to 15 min (rows filed before the rules: raw end - start)';
