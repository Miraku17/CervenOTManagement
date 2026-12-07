# Overtime rules (Dec 9 ERP enhancements, Overtime #1–5)

## Why
Payroll currently gets whatever the employee types: total OT = end − start, no checks. The client wants OT hours computed by fixed rules so the OT Report can go straight to payroll: meal breaks deducted, 15‑minute increments, OT night differential, OT typed by pay category, and OT only filed for real, completed duty.

## Rules (decided with the user, 2026‑12‑07)
Computed from the filed OT start/end (wall‑clock PH times; an end at or before the start means the next day):

1. **Meal break.** Only when the raw OT is **more than 4 h**: subtract the **overlap** with each meal window (6–7 AM, 12–1 PM, 6–7 PM, including next‑day windows), at most 1 h per window.
2. **Rounding.** Paid OT = (raw − meal break), **rounded down** to a completed 15‑minute block (2 h 52 m → 2.75).
3. **OT night differential.** Minutes of the OT inside 10 PM–6 AM, rounded down to 15 minutes, in decimal hours. Meal windows never overlap 10 PM–6 AM, so the two rules don't interact.
4. **OT types.** Regular, Holiday, Rest Day, Travel Time. Required at filing.
5. **Filing checks** (Regular, Holiday, Rest Day; **Travel Time skips them**, approvers check it manually):
   - The day has a **completed** IN/OUT (no open session).
   - The OT lies **inside the actual IN/OUT** (earliest clock‑in to latest clock‑out that day).
   - Regular OT: total clocked time that day is **at least 9 h**, and the OT lies **outside the scheduled shift**.
   - Holiday OT only on a holiday; Rest Day OT only on a scheduled rest day.

## Approaches considered
- **Compute at filing and store (chosen).** One shared helper used by file and edit. `total_hours` becomes the paid OT hours, so every existing screen shows the right number with no change. Stored values don't shift if rules change later.
- **Compute at report time.** No migration, but every screen that shows hours would need the logic, and old approved requests would silently change.
- **Database trigger.** Same result as the chosen approach, but the logic is in SQL, out of sight of the app code and harder to test.

## Design
- **DB (`supabase/overtime_rules.sql`, run in prod before merge):** `overtime_v2` gains `ot_type text not null default 'regular'` (check in regular/holiday/rest_day/travel_time), `meal_break_minutes integer`, `night_diff_hours numeric`. Existing rows stay as they are: type Regular, blank meal break and ND.
- **`lib/overtimeRules.ts`:** a pure `computeOvertime(start, end)` that returns the meal break, paid hours and ND hours, with an assert‑based self‑check. Also `validateOvertimeFiling(...)` for the checks in rule 5.
- **APIs:** `overtime/file-request` and `overtime/update-request` validate, compute, and store `total_hours` (paid), `meal_break_minutes`, `night_diff_hours` and `ot_type`. Operations Manager auto‑approval is unchanged but still goes through the checks.
- **Filing form:** an OT type picker, pre‑selected from the date (holiday → Holiday, rest day → Rest Day, otherwise Regular), plus a live preview: "Paid OT 3.75 h (meal break −0:30) · Night diff 1.00 h".
- **OT Report:** adds OT Type, Meal Break (H) and OT Night Diff (H) columns. Total OT Hours is the paid hours.
- **Admin and employee OT lists:** show the OT type.

## Left to the builder
- OT after midnight for a night shift: the OT date is the shift's date. If the same‑day placement falls outside the IN/OUT, try the next day.
- Shared shift‑window helper with the DTR export (moved from `export-attendance.ts`).

## Non‑goals
- Pay rates and multipliers stay with payroll. The type is a label.
- No recomputing of existing requests.
