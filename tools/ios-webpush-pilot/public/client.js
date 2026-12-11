'use strict';
const $=id=>document.getElementById(id);
const buttons=['enable','test','disable'];
const status=text=>{$('result').textContent=text;};
const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
$('zone').textContent='منطقة الجهاز الزمنية: '+zone;
let manager=null, publicKey=null, busy=false;
function setBusy(flag){busy=flag;buttons.forEach(id=>{$(id).disabled=flag||!manager||!publicKey;});}
async function json(route,method='GET',data=undefined,auth=true){
  const headers=auth?{Authorization:'Bearer '+$('code').value}:{};
  if(method!=='GET')headers['Content-Type']='application/json';
  const r=await fetch('/api/'+route,{method,headers,body:data===undefined?undefined:JSON.stringify(data),cache:'no-store'});
  const result=await r.json();
  if(!r.ok)throw Object.assign(new Error(result.kind),{kind:result.kind});
  return result;
}
async function init(){
  const appleTouch=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  if(!window.isSecureContext){
    $('availability').textContent='يتطلب الإشعار موقعًا آمنًا عبر HTTPS.';return;
  }
  if(appleTouch&&!standalone){
    $('availability').textContent='من قائمة المشاركة، أضف هذه التجربة إلى الشاشة الرئيسية ثم افتحها من الأيقونة.';return;
  }
  if(!navigator.serviceWorker||!('Notification' in window)){
    $('availability').textContent='إشعارات Web Push غير متاحة في هذا المتصفح.';return;
  }
  await navigator.serviceWorker.register('/sw.js');
  const registration=await navigator.serviceWorker.ready;
  manager=registration.pushManager;
  if(!manager){$('availability').textContent='إشعارات Web Push غير متاحة في هذا المتصفح.';return;}
  const {publicKey:encoded}=await json('key','GET',undefined,false);
  let b64=encoded.replace(/-/g,'+').replace(/_/g,'/');
  b64=b64.padEnd(Math.ceil(b64.length/4)*4,'=');
  publicKey=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  $('availability').textContent='يمكنك تفعيل الإشعارات باختيار الموعد وإدخال رمز الإعداد.';
  setBusy(false);
}
async function action(fn){if(busy||!manager||!publicKey)return;setBusy(true);
  try{await fn();}
  catch(err){const messages={unauthorized:'رمز الإعداد غير صحيح.',expired:'انتهى اشتراك الجهاز. أعد التفعيل.',inactive:'فعّل التذكير أولًا.',unavailable:'تعذّر إرسال الإشعار الآن.', 'slow-down':'انتظر 15 ثانية قبل تجربة إرسال جديدة.'};status(messages[err.kind]??(Notification.permission==='denied'?'تم رفض الإذن. يمكنك تغييره من الإعدادات.':'لم تكتمل العملية. تحقّق من الاتصال وحاول مرة أخرى.'));}
  finally{setBusy(false);}
}
document.querySelector('form').addEventListener('submit',event=>{
  event.preventDefault();action(async()=>{
    // subscribe() starts directly in the tap handler: waiting for a network request would consume activation.
    const subscription=await manager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey});
    await json('reminder','POST',{subscription:subscription.toJSON(),schedule:{time:$('time').value,zone}});
    status('حُفظ الموعد. جرّب الإرسال للتأكد من وصول إشعار على جهازك.');
  });
});
$('test').onclick=()=>{if(document.querySelector('form').reportValidity())action(async()=>{await json('test','POST',{});status('قبلت خدمة الإشعارات رسالة الاختبار. تأكد من ظهورها على جهازك.');});};
$('disable').onclick=()=>{if(document.querySelector('form').reportValidity())action(async()=>{
  await json('reminder','DELETE',{});
  try{await (await manager.getSubscription())?.unsubscribe();}catch{}
  status('أُوقف التذكير وحُذف الاشتراك من الخادم.');
});};
init().catch(()=>{$('availability').textContent='تعذّر الاتصال بخدمة الإشعارات. أعد فتح الصفحة بعد الاتصال.';});
