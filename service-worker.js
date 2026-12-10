const ICON_URL = new URL('./icons/icon-192.png?v=4', self.registration.scope).href;
const BADGE_URL = new URL('./icons/icon-192.png?v=4', self.registration.scope).href;

self.addEventListener('push', event => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }

  const title = typeof payload.title === 'string' && payload.title.trim()
    ? payload.title.trim().slice(0, 120)
    : 'Daimi';
  const body = typeof payload.body === 'string' ? payload.body.slice(0, 500) : '';
  const target = typeof payload.url === 'string' ? payload.url : './index.html';
  const notificationUrl = new URL(target, self.registration.scope);
  if (notificationUrl.origin !== self.location.origin) notificationUrl.href = self.registration.scope;

  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: ICON_URL,
    badge: BADGE_URL,
    data: { url: notificationUrl.href },
    tag: typeof payload.tag === 'string' ? payload.tag.slice(0, 64) : 'daimi-push',
    renotify: false
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const requestedUrl = event.notification.data?.url || new URL('./index.html', self.registration.scope).href;
  const target = new URL(requestedUrl, self.registration.scope);
  if (target.origin !== self.location.origin) target.href = self.registration.scope;

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        await client.navigate(target.href);
        return client.focus();
      }
    }
    return self.clients.openWindow(target.href);
  })());
});
