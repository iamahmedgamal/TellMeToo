// Only here for notifications. Nothing is cached, so nobody gets stuck on an old version.
self.addEventListener('push', e => {
  const ar = (self.navigator.language || 'ar').startsWith('ar');
  e.waitUntil(self.registration.showNotification('TellMeToo', { body: ar ? 'وصلتك رسالة جديدة' : 'You have a new message', icon: '/icon-192.png', badge: '/badge.png', tag: 'new-message', renotify: true, dir: ar ? 'rtl' : 'ltr' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then(all => { const open = all.find(c => new URL(c.url).pathname === '/'); return open ? open.focus() : clients.openWindow('/'); }));
});
