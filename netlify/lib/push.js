const PUSH_ENDPOINT_HOSTS = new Set([
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
  'notify.windows.com'
]);
const { PushSubscription } = require('../domain/entities');

class NotificationService {
  static getVapidConfig() {
    const publicKey = String(process.env.VAPID_PUBLIC_KEY || '').trim();
    const privateKey = String(process.env.VAPID_PRIVATE_KEY || '').trim();
    const subject = String(process.env.VAPID_SUBJECT || '').trim();
    const isValidKey = value => /^[A-Za-z0-9_-]{40,100}$/.test(value);
    const isValidSubject = value => {
      if (value.startsWith('mailto:')) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.slice(7));
      try { return new URL(value).protocol === 'https:'; } catch { return false; }
    };
    if (!isValidKey(publicKey) || !isValidKey(privateKey) || !isValidSubject(subject)) return null;
    return { publicKey, privateKey, subject };
  }

  static normalizeSubscription(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const endpoint = typeof value.endpoint === 'string' ? value.endpoint.trim() : '';
    const keys = value.keys;
    if (!endpoint || endpoint.length > 2048 || !keys || typeof keys !== 'object') return null;
    if (!PushSubscription.isValidEndpoint(endpoint)) return null;
    const parsedEndpoint = new URL(endpoint);
    if (
        (!PUSH_ENDPOINT_HOSTS.has(parsedEndpoint.hostname.toLowerCase()) &&
          !parsedEndpoint.hostname.toLowerCase().endsWith('.notify.windows.com'))) return null;
    const p256dh = typeof keys.p256dh === 'string' ? keys.p256dh : '';
    const auth = typeof keys.auth === 'string' ? keys.auth : '';
    if (!/^[A-Za-z0-9_-]{80,200}$/.test(p256dh) || !/^[A-Za-z0-9_-]{16,100}$/.test(auth)) return null;
    return { endpoint: parsedEndpoint.href, keys: { p256dh, auth } };
  }
}

module.exports = {
  NotificationService,
  getVapidConfig: () => NotificationService.getVapidConfig(),
  normalizePushSubscription: value => NotificationService.normalizeSubscription(value)
};
