// Calendar dates in America/New_York. A date-only string is already a calendar
// day and is left as-is. A timestamp is converted before it is compared, so
// an evening check-in in New York is not counted as the next UTC day.

export function nyToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function nyDay(value: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return null;
  return nyToday(new Date(time));
}
