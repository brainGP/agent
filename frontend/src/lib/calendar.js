export function monthKey(date) {
  return date.slice(0, 7);
}
export function shiftMonth(month, offset) {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1 + offset, 1));
  return date.toISOString().slice(0, 7);
}
export function shiftDate(date, days) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
export function calendarDays(month) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const start = 1 - ((first.getUTCDay() + 6) % 7);
  return Array.from({ length: 42 }, (_, i) =>
    new Date(Date.UTC(y, m - 1, start + i)).toISOString().slice(0, 10),
  );
}
export function dateLabel(date, options = {}) {
  // Some browsers lack mn-MN and silently fall back to English.
  const value = new Date(`${date}T12:00:00Z`);
  const showDay = !Object.hasOwn(options, 'day') || options.day !== undefined;
  const weekdays = ['Ням', 'Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба'];
  return `${options.year ? `${value.getUTCFullYear()} оны ` : ''}${value.getUTCMonth() + 1} сар${showDay ? `ын ${value.getUTCDate()}` : ''}${options.weekday ? ` · ${weekdays[value.getUTCDay()]}` : ''}`;
}
