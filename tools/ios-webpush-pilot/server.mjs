import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdir,readFile,rename,unlink,writeFile} from 'node:fs/promises';
import {randomUUID,timingSafeEqual} from 'node:crypto';
import webpush from 'web-push';
import {createEngine,makePayload,validateSubscription,validateTime} from './core.mjs';
const base=path.dirname(fileURLToPath(import.meta.url));
const Static=new Map([['/',['index.html','text/html; charset=utf-8']],['/client.js',['client.js','text/javascript; charset=utf-8']],
  ['/style.css',['style.css','text/css; charset=utf-8']],['/sw.js',['sw.js','text/javascript; charset=utf-8']],
  ['/manifest.webmanifest',['manifest.webmanifest','application/manifest+json']],['/icon-192.png',['icon-192.png','image/png']],['/icon-512.png',['icon-512.png','image/png']]]);
export async function start({env=process.env,sendOverride}={}){
  const {SITE_ORIGIN,VAPID_SUBJECT,VAPID_PUBLIC_KEY,VAPID_PRIVATE_KEY,PUSH_SETUP_CODE}=env;
  makePayload(SITE_ORIGIN);
  const origin=new URL(SITE_ORIGIN).origin;
  if(!PUSH_SETUP_CODE||PUSH_SETUP_CODE.length<24) throw new Error('Set at least 24 random characters for PUSH_SETUP_CODE');
  webpush.setVapidDetails(VAPID_SUBJECT,VAPID_PUBLIC_KEY,VAPID_PRIVATE_KEY);
  const dir=path.resolve(env.PUSH_DATA_DIR||path.join(base,'.private'));
  await mkdir(dir,{mode:0o700,recursive:true});
  const file=path.join(dir,'subscription.json');
  const engine=await createEngine({load:async()=>{
    try{
      const raw=JSON.parse(await readFile(file,'utf8'));
      return {subscription:validateSubscription(raw?.subscription),schedule:validateTime(raw?.schedule),
        lastSlot:/^\d{4}-\d\d-\d\d$/.test(raw?.lastSlot)?raw.lastSlot:null,
        retryAfterMs:Number.isSafeInteger(raw?.retryAfterMs)?raw.retryAfterMs:null};
    }catch(e){if(e.code==='ENOENT')return null;throw e;}
  },save:async state=>{
    if(!state){await unlink(file).catch(e=>{if(e.code!=='ENOENT')throw e;});return;}
    const tmp=path.join(dir,`.${randomUUID()}.tmp`);
    try {await writeFile(tmp,JSON.stringify(state),{flag:'wx',mode:0o600});await rename(tmp,file);}
    finally {await unlink(tmp).catch(()=>{});}
  },send:sendOverride||((subscription,isTest)=>webpush.sendNotification(subscription,JSON.stringify(makePayload(SITE_ORIGIN,isTest)),
        {TTL:isTest?120:900,urgency:'normal',timeout:10000,contentEncoding:'aes128gcm'}))});
  function authed(req){
    const actual=Buffer.from(req.headers.authorization||'');
    const expected=Buffer.from(`Bearer ${PUSH_SETUP_CODE}`);
    return actual.length===expected.length&&timingSafeEqual(actual,expected);
  }
  async function bodyJSON(req){
    let n=0; const parts=[];
    for await(const buf of req){n+=buf.length;if(n>8192)throw Object.assign(new Error('Body too large'),{status:413});parts.push(buf);}
    return JSON.parse(Buffer.concat(parts).toString());
  }
  let lastTest=0,windowBegin=0,attempts=0;
  const server=http.createServer({maxHeaderSize:16384,requestTimeout:10000},async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    function json(code,data){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}
    try{
      const route=new URL(req.url,'http://localhost').pathname;
      if(req.method==='GET'&&Static.has(route)){const [name,type]=Static.get(route);res.writeHead(200,{'Content-Type':type});res.end(await readFile(path.join(base,'public',name)));return;}
      if(route==='/api/key'&&req.method==='GET'){json(200,{publicKey:VAPID_PUBLIC_KEY});return;}
      if(!route.startsWith('/api/')){json(404,{kind:'missing'});return;}
      const now=Date.now();
      if(now-windowBegin>60000){windowBegin=now;attempts=0;}
      if(req.headers.origin&&req.headers.origin!==origin){json(403,{kind:'origin'});return;}
      if(!authed(req)){if(++attempts>12){json(429,{kind:'slow-down'});return;}json(401,{kind:'unauthorized'});return;}
      if(route==='/api/status'&&req.method==='GET'){json(200,engine.status());return;}
      if(req.headers.origin!==origin||req.headers['content-type']!=='application/json'){json(403,{kind:'origin'});return;}
      if(route==='/api/reminder'&&req.method==='POST'){json(200,await engine.enroll(await bodyJSON(req)));return;}
      if(route==='/api/reminder'&&req.method==='DELETE'){json(200,await engine.disable());return;}
      if(route==='/api/test'&&req.method==='POST'){
        if(now-lastTest<15000){json(429,{kind:'slow-down'});return;}lastTest=now;
        const result=await engine.testPush();json(result.kind==='accepted'?202:result.kind==='unavailable'?502:409,result);return;
      }
      json(404,{kind:'missing'});
    } catch(e){if(!res.headersSent)json(e.status||((e instanceof TypeError||e instanceof SyntaxError)?400:500),{kind:'invalid-or-failed'});else res.destroy();}
  });
  // Intentionally private by default. Put the pilot behind a deliberate HTTPS reverse proxy.
  const port=Number(env.PORT??8765);
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  const tick=()=>engine.tick().catch(()=>console.error('Reminder state could not be updated'));
  const timer=setInterval(tick,30000);
  server.on('close',()=>clearInterval(timer));
  if(!sendOverride)tick();
  return server;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const server=await start();
  console.log(`Reminder listening on loopback port ${server.address().port} behind an HTTPS proxy`);
}
