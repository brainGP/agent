import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarDays, shiftMonth, shiftDate, dateLabel } from '../frontend/src/lib/calendar.js';

test('calendar remains Monday-first and includes leap days and year boundaries', () => {
  const leap = calendarDays('2024-02');
  assert.equal(leap.length, 42);
  assert.equal(leap[0], '2024-01-29');
  assert(leap.includes('2024-02-29'));
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  const dates = calendarDays('2026-11');
  assert.equal(dates[0], '2026-10-26');
  assert.equal(new Set(dates).size, 42);
});

test('calendar date navigation crosses weeks, leap days and year boundaries', () => {
  assert.equal(shiftDate('2026-11-22', -7), '2026-11-15');
  assert.equal(shiftDate('2026-01-01', -1), '2025-12-31');
  assert.equal(shiftDate('2024-02-28', 1), '2024-02-29');
  assert.equal(shiftDate('2024-02-29', 1), '2024-03-01');
  assert.equal(dateLabel('2026-11-21', { weekday: 'long' }), '11 сарын 21 · Бямба');
  assert.equal(dateLabel('2026-11-01', { year: 'numeric', day: undefined }), '2026 оны 11 сар');
});
