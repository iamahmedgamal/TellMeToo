// Cache the public shell only. Never cache API, inbox, overlay, or auth requests.
const CACHE='qna-shell-v3';
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['/','/mark.svg','/manifest.webmanifest','/brand-mark-light.svg','/brand-mark-dark.svg','/wordmark-light.svg','/wordmark-dark.svg','/brand-lockup-light.svg','/brand-lockup-dark.svg'])).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('qna-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==self.location.origin||(!['/','/mark.svg','/manifest.webmanifest','/brand-mark-light.svg','/brand-mark-dark.svg','/wordmark-light.svg','/wordmark-dark.svg','/brand-lockup-light.svg','/brand-lockup-dark.svg'].includes(u.pathname)&&!/^\/assets\/[a-z0-9_.-]+\.(?:js|css)$/i.test(u.pathname)))return;e.respondWith(fetch(e.request).then(r=>{if(r.ok){const copy=r.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(e.request,copy)));}return r;}).catch(()=>caches.match(e.request)));});

// Privacy-safe generic push notifications: never include private message text or sender identity.
self.addEventListener('push',e=>{
  const data=(()=>{try{return e.data?.json()||{};}catch{return {};}})();
  const title=data.title||'TellMeToo';
  const body=data.body||'عندك إشعار جديد على TellMeToo · You have a new notification';
  e.waitUntil(self.registration.showNotification(title,{
    body,
    icon:'/brand/app-icon-192.png',
    badge:'/brand/app-icon-192.png',
    tag:'tellmetoo-activity',
    renotify:true,
    data:{url:data.url||'/'}
  }));
});

self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const target=e.notification?.data?.url||'/';
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
    for(const client of list){
      if('focus' in client){return client.focus();}
    }
    return self.clients.openWindow(target);
  }));
});
