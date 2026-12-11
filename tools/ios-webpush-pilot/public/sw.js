'use strict';
self.addEventListener('push',event=>{
  let n={};try{n=event.data?.json()?.notification??{};}catch{}
  const test=n.tag==='explapp-reminder-test';
  event.waitUntil(self.registration.showNotification(test?'اختبار إشعار المشتريات':'تذكير المشتريات',{
    body:test?'وصل الإشعار التجريبي.':'حان وقت مراجعة قائمة المشتريات.',
    lang:'ar',dir:'rtl',tag:test?'explapp-reminder-test':'explapp-reminder-daily',
    icon:'/icon-192.png'}));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const url=new URL('/',self.location.origin).href;
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(windows=>{
    const tab=windows.find(t=>t.url===url);
    return tab?tab.focus():self.clients.openWindow(url);
  }));
});
