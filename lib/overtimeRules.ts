// Overtime pay rules (Dec 9 ERP enhancements, Overtime #1–5). Pure, so the filing form
// preview and the APIs compute the same numbers. Times are PH wall-clock "HH:MM".

export const OT_TYPES = ['regular', 'holiday', 'rest_day', 'travel_time'] as const;
export type OvertimeType = (typeof OT_TYPES)[number];

export const OT_TYPE_LABELS: Record<OvertimeType, string> = {
  regular: 'Regular OT',
  holiday: 'Holiday OT',
  rest_day: 'Rest Day OT',
  travel_time: 'Travel Time OT',
};

export const isOvertimeType = (v: unknown): v is OvertimeType => OT_TYPES.includes(v as OvertimeType);

const DAY = 24 * 60;
const MEAL_WINDOW_STARTS = [6 * 60, 12 * 60, 18 * 60]; // 6–7 AM, 12–1 PM, 6–7 PM
const MEAL_DEDUCTION_AFTER = 4 * 60; // only OT longer than 4 h gets meal breaks deducted

const toMinutes = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
const overlap = (a1: number, a2: number, b1: number, b2: number) => Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
const quarterHoursDown = (minutes: number) => (Math.floor(minutes / 15) * 15) / 60;

/** OT as minutes from midnight of the OT date; an end before the start is on the next day. */
export function otSpan(start: string, end: string) {
  const s = toMinutes(start);
  let e = toMinutes(end);
  if (e < s) e += DAY;
  return { start: s, end: e };
}

export function computeOvertime(start: string, end: string) {
  const span = otSpan(start, end);
  const rawMinutes = span.end - span.start;
  let mealBreakMinutes = 0;
  let nightMinutes = 0;
  for (const day of [0, DAY, 2 * DAY]) {
    if (rawMinutes > MEAL_DEDUCTION_AFTER) {
      for (const w of MEAL_WINDOW_STARTS) mealBreakMinutes += overlap(span.start, span.end, day + w, day + w + 60);
    }
    nightMinutes += overlap(span.start, span.end, day - 2 * 60, day + 6 * 60); // 10 PM the night before – 6 AM
  }
  return {
    rawMinutes,
    mealBreakMinutes,
    paidHours: quarterHoursDown(rawMinutes - mealBreakMinutes), // completed 15-minute blocks only
    nightDiffHours: quarterHoursDown(nightMinutes),
  };
}
