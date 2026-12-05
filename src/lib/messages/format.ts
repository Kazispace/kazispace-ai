/**
 * When a message arrived, for its row (messages.md, Rows): the time today, the weekday within the last
 * seven days, otherwise the date; in the app's language and the user's own time zone.
 */
export function formatRowTime(iso: string, locale: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const sameDay =
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  if (sameDay) return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const sixDaysBefore = startOfToday - 6 * 24 * 60 * 60 * 1000;
  // Earlier this week: six calendar days back, so the weekday never names today's own.
  if (d.getTime() >= sixDaysBefore && d.getTime() < startOfToday) {
    return d.toLocaleDateString(locale, { weekday: 'short' });
  }
  return d.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** The date and time, for the message screen. */
export function formatFullTime(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(locale, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
