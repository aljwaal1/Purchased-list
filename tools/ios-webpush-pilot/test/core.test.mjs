import assert from 'node:assert/strict';
import test from 'node:test';
import {generateKeyPairSync,randomBytes} from 'node:crypto';
import {validateSubscription,validateTime,dueSlot,createEngine,makePayload} from '../core.mjs';
const pub=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'jwk'});
const client={endpoint:'https://web.push.apple.com/ABC123',keys:{p256dh:Buffer.concat([Buffer.from([4]),Buffer.from(pub.x,'base64url'),Buffer.from(pub.y,'base64url')]).toString('base64url'),auth:randomBytes(16).toString('base64url')}};
const schedule={time:'20:30',zone:'Asia/Amman'};
test('accepts a real Apple subscription and refuses external/internal/proxy destinations',()=>{
  assert.deepEqual(validateSubscription(client),client);
  for (const endpoint of ['http://web.push.apple.com/a','https://localhost/a','https://127.0.0.1/a','https://web.push.apple.com.evil.test/a','https://web.push.apple.com@bad.test/a','https://user@web.push.apple.com/a','https://web.push.apple.com:8080/a','https://web.push.apple.com./a','https://web.push.apple.com/a#fragment']) assert.throws(()=>validateSubscription({...client,endpoint}));
  assert.throws(()=>validateSubscription({...client,keys:{...client.keys,auth:'abc'}}));
});
test('recognizes local time and rejects invalid time or timezone',()=>{
  assert.deepEqual(validateTime(schedule),schedule);
  for (const data of [{time:'2:15',zone:'Africa/Cairo'},{time:'24:00',zone:'UTC'},{time:'08:65',zone:'UTC'},{time:'08:00',zone:'Other/City'}]) assert.throws(()=>validateTime(data));
  assert.equal(dueSlot(schedule,new Date('2026-12-11T17:30:42Z')),'2026-12-11');
  assert.equal(dueSlot(schedule,new Date('2026-12-11T17:29:59Z')),null);
  assert.equal(dueSlot(schedule,new Date('2026-12-11T17:47:00Z')),null);
  assert.equal(dueSlot({time:'02:30',zone:'Europe/Stockholm'},new Date('2026-10-25T00:30:00Z')),'2026-10-25');
  assert.equal(dueSlot({time:'02:30',zone:'Europe/Stockholm'},new Date('2026-10-25T01:30:00Z')),'2026-10-25');
});
test('claims before sending and does not send twice across restart or concurrent ticks', async()=>{
  let disk=null,sent=0;
  const config={load:async()=>structuredClone(disk),save:async(x)=>{disk=structuredClone(x);},send:async()=>{assert.equal(disk.lastSlot,'2026-12-11');++sent;}};
  const a=await createEngine(config);
  await a.enroll({subscription:client,schedule});
  const now=new Date('2026-12-11T17:31:00Z');
  await Promise.all([a.tick(now),a.tick(now),a.tick(now)]);
  const b=await createEngine(config);
  await b.tick(now);
  assert.equal(sent,1);
  assert.equal(b.status().active,true);
});
test('expiry and disable actually drop the stored secret and avoid failed sends',async()=>{
  let disk=null;
  const engine=await createEngine({load:async()=>disk,save:async(x)=>{disk=x;},send:async()=>{throw Object.assign(new Error('expired'),{statusCode:410});}});
  await engine.enroll({subscription:client,schedule});
  assert.deepEqual(await engine.testPush(),{kind:'expired'});
  assert.equal(disk,null);
  assert.deepEqual(engine.status(),{active:false});
  await engine.enroll({subscription:client,schedule});
  assert.deepEqual(await engine.disable(),{active:false});
  assert.equal(disk,null);
});
test('payload is an explicit visible notification, generic and navigation cannot leave this PWA',()=>{
  const payload=makePayload('https://pwa.example.test',false);
  assert.equal(payload.web_push,8030);
  assert.equal(payload.notification.navigate,'https://pwa.example.test/');
  assert.equal(payload.notification.title,'تذكير المشتريات');
  assert.ok(!JSON.stringify(payload).includes('ABC123'));
  assert.throws(()=>makePayload('http://pwa.example.test'));
  assert.throws(()=>makePayload('https://pwa.example.test/path?q=1'));
});

test('backs off after an explicit 429 and retries once across a process restart', async()=>{
  let disk=null,sent=0;
  const config={load:async()=>structuredClone(disk),save:async x=>{disk=structuredClone(x);},
    clock:()=>Date.parse('2026-12-11T17:30:02Z'),send:async()=>{
    ++sent;
    throw Object.assign(new Error('throttled'),{statusCode:429,headers:{'retry-after':'120'}});
  }};
  const a=await createEngine(config);
  await a.enroll({subscription:client,schedule});
  await a.tick(new Date('2026-12-11T17:30:02Z'));
  const b=await createEngine(config);
  await b.tick(new Date('2026-12-11T17:32:01Z'));
  assert.equal(sent,1,'honor Retry-After even after restart');
  await Promise.all([b.tick(new Date('2026-12-11T17:32:02Z')),b.tick(new Date('2026-12-11T17:33:00Z'))]);
  assert.equal(sent,2,'a confirmed rate limit gets one retry, never a loop');
  await b.tick(new Date('2026-12-11T17:45:00Z'));
  assert.equal(sent,2,'never deliver after the scheduled grace period');
});

test('does not retry after an ambiguous timeout or an expired retry window', async()=>{
  for(const error of [new Error('ETIMEDOUT'),Object.assign(new Error('throttled'),{statusCode:429,headers:{'retry-after':'1800'}})]){
    let sent=0;
    const engine=await createEngine({load:async()=>null,save:async()=>{},
      clock:()=>Date.parse('2026-12-11T17:30:00Z'),send:async()=>{++sent;throw error;}});
    await engine.enroll({subscription:client,schedule});
    for(const minute of [30,31,34,44,59])await engine.tick(new Date(`2026-12-11T17:${minute}:00Z`));
    assert.equal(sent,1);
  }
});

test('measures a relative Retry-After from the provider response time, not request time',async()=>{
  let sent=0;
  const providerResponse=Date.parse('2026-12-11T17:30:10Z');
  const engine=await createEngine({load:async()=>null,save:async()=>{},clock:()=>providerResponse,send:async()=>{
    if(++sent===1)throw Object.assign(new Error('throttled'),{statusCode:429,headers:{'retry-after':'60'}});
  }});
  await engine.enroll({subscription:client,schedule});
  await engine.tick(new Date('2026-12-11T17:30:00Z'));
  await engine.tick(new Date('2026-12-11T17:31:00Z'));
  assert.equal(sent,1,'provider cooldown has 10 seconds remaining');
  await engine.tick(new Date('2026-12-11T17:31:10Z'));
  assert.equal(sent,2,'retry precisely after cooldown expires');
});
