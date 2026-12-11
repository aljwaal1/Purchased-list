const pushHosts = new Set(['web.push.apple.com','fcm.googleapis.com','updates.push.services.mozilla.com']);
function fail(){throw new TypeError('Invalid subscription or schedule');}
function key(s,n){
  if(typeof s!=='string'||!/^[-_a-z0-9]{16,90}$/i.test(s)) fail();
  const bytes=Buffer.from(s,'base64url');
  if(bytes.length!==n||bytes.toString('base64url')!==s||(n===65&&bytes[0]!==4)) fail();
  return s;
}
export function validateSubscription(value){
  if(typeof value?.endpoint!=='string'||value.endpoint.length>2048||value.endpoint!==value.endpoint.trim()) fail();
  let u; try{u=new URL(value.endpoint);}catch{fail();}
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.pathname==='/'||
     !(pushHosts.has(u.hostname)||u.hostname.endsWith('.push.apple.com'))) fail();
  return {endpoint:u.href,keys:{p256dh:key(value.keys?.p256dh,65),auth:key(value.keys?.auth,16)}};
}
export function validateTime(value){
  if(typeof value?.time!=='string'||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value.time)||
    typeof value?.zone!=='string'||value.zone.length>80) fail();
  try {new Intl.DateTimeFormat('en-US',{timeZone:value.zone}).format();} catch{fail();}
  return {time:value.time,zone:value.zone};
}
export function dueSlot(schedule, now){
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:schedule.zone,year:'numeric',month:'2-digit',
    day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
  const {day,month,year,hour,minute}=Object.fromEntries(parts.map(x=>[x.type,x.value]));
  const [hh,mm]=schedule.time.split(':').map(Number);
  const delta=Number(hour)*60+Number(minute)-(hh*60+mm);
  return delta>=0&&delta<15?`${year}-${month}-${day}`:null;
}
export function makePayload(origin, isTest=false){
  const u=new URL(origin);
  if(u.protocol!=='https:'||u.username||u.password||u.href!==u.origin+'/') throw new TypeError('Set an HTTPS site origin');
  return {web_push:8030,notification:{title:isTest?'اختبار إشعار المشتريات':'تذكير المشتريات',
    body:isTest?'وصل الإشعار التجريبي.':'حان وقت مراجعة قائمة المشتريات.',
    lang:'ar',dir:'rtl',tag:isTest?'explapp-reminder-test':'explapp-reminder-daily',
    navigate:u.origin+'/' }};
}
function retryTime(header,now){
  const value=typeof header==='string'?header.trim():'';
  const fromHeader=/^\d{1,9}$/.test(value)?now+Number(value)*1000:Date.parse(value);
  return Number.isFinite(fromHeader)?Math.max(now+60000,fromHeader):now+60000;
}
export async function createEngine({load,save,send,clock=()=>Date.now()}){
  let state=await load(),queue=Promise.resolve();
  const serial=fn=>{const run=queue.then(fn);queue=run.catch(()=>{});return run;};
  const status=()=>state?{active:true,schedule:{...state.schedule}}:{active:false};
  async function persist(obj){await save(obj); state=obj;}
  async function deliver(isTest){
    if(!state)return {kind:'inactive'};
    try{await send(state.subscription,isTest);return {kind:'accepted'};}
    catch(e){if([404,410].includes(e?.statusCode)){await persist(null);return {kind:'expired'};}
      if(e?.statusCode===429)return {kind:'rate-limited',retryAfter:e.headers?.['retry-after']};
      return {kind:'unavailable'};}
  }
  return {status,enroll:raw=>serial(async()=>{
      const subscription=validateSubscription(raw?.subscription);
      const schedule=validateTime(raw?.schedule);
      // Editing a reminder cannot send again on a date already claimed.
      await persist({subscription,schedule,lastSlot:state?.lastSlot??null,retryAfterMs:null});
      return status();
    }),disable:()=>serial(async()=>{await persist(null);return status();}),
    testPush:()=>serial(async()=>{
      const result=await deliver(true);
      return result.kind==='rate-limited'?{kind:'unavailable'}:result;
    }),tick:(now=new Date())=>serial(async()=>{
      if(!state)return {kind:'inactive'};
      const slot=dueSlot(state.schedule,now);
      if(!slot)return {kind:'not-due'};
      if(state.lastSlot===slot){
        if(!Number.isSafeInteger(state.retryAfterMs)||now.getTime()<state.retryAfterMs)return {kind:'not-due'};
        await persist({...state,retryAfterMs:null}); // Consume the sole retry before sending.
        const result=await deliver(false);
        return result.kind==='rate-limited'?{kind:'unavailable'}:result;
      }
      // Claim before the request. An ambiguous timeout never causes a second send.
      await persist({...state,lastSlot:slot,retryAfterMs:null});
      const result=await deliver(false);
      if(result.kind==='rate-limited'){
        const at=retryTime(result.retryAfter,Math.max(now.getTime(),clock()));
        if(dueSlot(state.schedule,new Date(at))===slot){
          await persist({...state,retryAfterMs:at});
          return {kind:'retry-scheduled'};
        }
        return {kind:'unavailable'};
      }
      return result;
    })};
}
