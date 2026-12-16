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
  const { execFileSync } = require('node:child_process');
  const result = execFileSync(process.execPath, ['-e', `const { calendarReminder } = require(process.argv[1]); process.stdout.write(calendarReminder('02:30', new Date(2026, 2, 8, 1, 0), 'fixture'));`, require.resolve('../shopping-quality.js')], { env: {...process.env, TZ: 'America/New_York'}, encoding: 'utf8' });
  assert.match(result, /DTSTART:20260309T023000\r\n/);
});

test('Backup parser rejects invalid data, unsafe IDs, and duplicate IDs', () => {
  const { parseBackup } = require('../shopping-quality.js');
  const item = {id:123, created:123, name:'الحليب', qty:2, price:1.75, cat:'dairy', note:'', done:false};
  for (const backup of [[], {items:null}, {items:[{...item,id:'1);foo()'}]}, {items:[item,item]}, {items:[{...item,qty:0}]}]) {
    assert.throws(() => parseBackup(JSON.stringify(backup)), /نسخة احتياطية غير صالحة/);
  }
  assert.deepEqual(parseBackup(JSON.stringify({items:[item]})), {items:[item], settings:{}, filter:{}});
});

test('backup retains unknown and explicit zero prices, and legacy price stays unchanged', () => {
  const { parseBackup } = require('../shopping-quality.js');
  const item={id:9,created:9,name:'حليب',qty:1,price:0,cat:'dairy',note:'',done:false};
  for (const extras of [{},{priceKnown:false},{priceKnown:true}]) {
    assert.deepEqual(parseBackup(JSON.stringify({items:[{...item,...extras}]})).items,[{...item,...extras}]);
  }
  assert.throws(()=>parseBackup(JSON.stringify({items:[{...item,price:5,priceKnown:false}]})),/نسخة احتياطية غير صالحة/);
});

test('checkout reports priced and unpriced pending items separately from purchased ones', () => {
  const {checkout}=require('../shopping-quality.js');
  const data=[
    {price:0, qty:1, priceKnown:false},
    {price:0, qty:1, priceKnown:true},
    {price:2.5, qty:2},
    {price:8, qty:2, done:true},
    {price:0, qty:1, priceKnown:false, done:true},
  ];
  assert.deepEqual(checkout(data),{pending:3, unpriced:1, amount:5});
  assert.deepEqual(checkout([]),{pending:0, unpriced:0, amount:0});
});
