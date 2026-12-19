'use strict';
const { test } = require('node:test');
const { readFileSync, existsSync } = require('node:fs');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const root = resolve(__dirname, '..');
const get = p => readFileSync(resolve(root,p),'utf8');
function verify(index,sw,stage) {
 for (const p of ['explapp-reminders.css','explapp-reminders.js']) {
  if (!index.includes('./'+p)) throw new Error('missing '+p+' from page');
  if (!sw.includes('./'+p)) throw new Error('missing '+p+' from offline shell');
  if (!stage.includes(p)) throw new Error('missing '+p+' from staging');
 }
 if (!index.includes('data-explapp-reminder')) throw new Error('no trigger');
 if (!sw.includes('ios-native-reminders')) throw new Error('offline shell not updated');
}

test('native reminder dialog remains available in the offline iOS staging',()=>{
  verify(get('index.html'),get('service-worker.js'),get('ios-preview/assets.json'));
  assert.equal((get('index.html').match(/data-explapp-reminder/g)||[]).length,1);
  for (const name of ['explapp-reminders.css','explapp-reminders.js']) assert(existsSync(resolve(root,name)), name);
});
test('web upgrade retains the distinct existing calendar export',()=>{
  assert(get('index.html').includes('id="calendarForm"'));
});
