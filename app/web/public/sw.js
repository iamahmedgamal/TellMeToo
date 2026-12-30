// Only here for notifications. Nothing is cached, so nobody gets stuck on an old version.
// The push is empty, so the worker asks our server what is new and says exactly that.
self.addEventListener('push', e => {
  const ar = (self.navigator.language || 'ar').startsWith('ar'), T = (a, b) => ar ? a : b;
  e.waitUntil((async () => {
    let body = T('فيه جديد على TellMeToo', 'Something new on TellMeToo'), url = '/';
    const show = () => self.registration.showNotification('TellMeToo', { body, data: { url }, icon: '/icon-192.png', badge: '/badge.png', tag: url.startsWith('/r/') ? url : 'new-message', renotify: true, dir: ar ? 'rtl' : 'ltr' });
    // First, a reply to something this browser sent and asked to hear about.
    try {
      const sub = await self.registration.pushManager.getSubscription();
      const r = await (await fetch('/api/reply-news', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) })).json();
      if (r.items?.length) { body = T('اترد على رسالتك', 'Your message got a reply'); url = r.items[0].path; return show(); }
    } catch { /* not waiting for any reply */ }
    try {
      const me = await (await fetch('/api/me', { cache: 'no-store' })).json();
      if (me.newest) {
        body = me.unread > 1 ? T(`عندك ${me.unread} رسايل جديدة مستنية ردك`, `${me.unread} new messages are waiting for you`)
          : me.newest.from ? T(`رسالة جديدة من ${me.newest.from}`, `New message from ${me.newest.from}`) : T('وصلك سؤال جديد من مجهول', 'New anonymous question');
        if (me.unread <= 1) url = '/?m=' + me.newest.id;
      } else if (me.notices > 0) { body = T('رسالة من فريق TellMeToo', 'A message from the TellMeToo team'); url = '/activity'; }
    } catch { /* signed out or offline: the general line stands */ }
    await show();
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data?.url || '/';
  e.waitUntil(clients.matchAll({ type: 'window' }).then(async all => {
    const open = all[0];
    if (!open) return clients.openWindow(url);
    await open.focus();
    return open.navigate(url).catch(() => clients.openWindow(url));
  }));
});
