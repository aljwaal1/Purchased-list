const CACHE_PREFIX='smart-shopping-pwa-';
const CACHE_NAME=CACHE_PREFIX+'v19-ios-native-reminders';
const ASSETS=['./explapp-reminders.css', './explapp-reminders.js', './calendar-reminder.js','./recurring-list.js','./shopping-budget.js','./','./index.html','./explapp-base.v1.css', './explapp-ui.v1.mjs','./manifest.json','./icon-192.png','./icon-512.png','./safari-mode.js','./shopping-quality.js?pricing=9'];

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting()));
});

self.addEventListener('activate',event=>{
  event.waitUntil(
    caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(CACHE_PREFIX)&&key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim())
  );
});

async function injectSafariMode(response){
  try{
    const type=response.headers.get('content-type')||'';
    if(!type.includes('text/html'))return response;
    let html=await response.text();
    if(!html.includes('safari-mode.js'))html=html.replace('</body>','<script src="safari-mode.js"></script></body>');
    const headers=new Headers(response.headers);
    headers.delete('content-length');
    return new Response(html,{status:response.status,statusText:response.statusText,headers});
  }catch(e){return response}
}

self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  const isNavigation=event.request.mode==='navigate';
  if(url.origin!==self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname))return;

  if(isNavigation&&url.origin===self.location.origin){
    event.respondWith((async()=>{
      try{
        const network=await fetch(event.request,{cache:'no-store'});
        if(network.status>=500)throw Error('Service unavailable');
        const cache=await caches.open(CACHE_NAME);
        if(network.ok) await cache.put('./index.html',network.clone());
        return injectSafariMode(network);
      }catch(e){
        const cached=await caches.match('./index.html');
        return cached?injectSafariMode(cached):Response.error();
      }
    })());
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(cache=>cache.match(event.request)).then(cached=>cached||fetch(event.request))
  );
});

self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const target=new URL('./index.html#open',self.location.href).href;
  event.waitUntil(
    clients.matchAll({type:'window',includeUncontrolled:true}).then(windows=>{
      for(const client of windows){
        if('focus' in client){client.navigate(target);return client.focus();}
      }
      return clients.openWindow?clients.openWindow(target):undefined;
    })
  );
});