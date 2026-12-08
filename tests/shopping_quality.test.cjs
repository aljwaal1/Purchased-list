const test = require('node:test');
const assert = require('node:assert/strict');
const { readNumber, westernDigits, calendarReminder, dayKey } = require('../shopping-quality.js');

test('Arabic, Persian and Western input preserve the same quantities', () => {
  for (const text of ['١٬٢٥٠٫٥٠', '۱٬۲۵۰٫۵۰', '1,250.50']) {
    assert.equal(readNumber(text), 1250.50);
  }
  assert.equal(westernDigits('١ ۲ 3'), '1 2 3');
  assert.equal(readNumber('', { empty: 0 }), 0);
});
test('pasted negatives, ambiguous commas, exponents and invalid groupings are not recorded', () => {
  for (const text of ['-5', '1,250', '١٬٢٥', '1e2', 'NaN', 'Infinity', 'دينار ١٠']) {
    assert.equal(readNumber(text), null);
  }
  assert.equal(readNumber('0', { minimum: 1 }), null);
});
test('calendar reminder starts next year when today has passed and has an at-event alarm', () => {
  const at = new Date(2026, 11, 31, 19);
  const calendar = calendarReminder('17:30', at, 'fixture');
  assert.match(calendar, /DTSTART:20270101T173000\r\n/);
  assert.match(calendar, /BEGIN:VALARM\r\nTRIGGER:PT0M\r\n/);
  assert.equal(calendarReminder('24:00', at, 'fixture'), null);
  assert.equal(dayKey(at), '2026-12-31');
});
test('skips the nonexistent clock time on the DST transition instead of changing the daily hour', () => {
  const at = new Date(2026, 2, 8, 1, 0);
  assert.match(calendarReminder('02:30', at, 'fixture'), /DTSTART:20260309T023000\r\n/);
});
