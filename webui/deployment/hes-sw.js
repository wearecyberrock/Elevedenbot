// HES alarm popups while HES is closed. Served at /hes-sw.js with scope /hes.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  event.waitUntil(self.registration.showNotification(data.title || 'HES reminder', {
    body: data.body || 'You have a new personal reminder. Open HES to view it.',
    tag: data.tag || 'hes-alarm',
    requireInteraction: data.requireInteraction !== false,
    data: {url: '/hes#alerts'},
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then((list) => {
    const open = list.find((client) => client.url.includes('/hes'));
    return open ? open.focus() : self.clients.openWindow(event.notification.data.url);
  }));
});
