const { SupabaseRepository } = require('../repositories/supabase-repository');
const webPush = require('web-push');
const { constantTimeEqual, isBoundedString, isValidRestaurantSlug, parseJsonObject } = require('../lib/request');
const { getSupabaseConfig, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');
const { getVapidConfig } = require('../lib/push');

function jsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    body: JSON.stringify(payload)
  };
}

async function loadSubscriptions(url, key, restaurantId, customerIds) {
  const pageSize = 500;
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await sbFetch(url, key,
      `push_subscriptions?restaurant_id=eq.${encodeURIComponent(restaurantId)}&customer_id=in.(${customerIds.join(',')})&select=id,subscription&order=created_at.asc&limit=${pageSize}&offset=${offset}`);
    rows.push(...(page || []));
    if (!page || page.length < pageSize) return rows;
  }
}

class BroadcastPushService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
  const body = parseJsonObject(event.body);
  if (!body) return jsonResponse(400, { error: 'Sorğu məlumatı etibarsızdır.' });

  const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
  const accessValue = body.accessCode ?? body.adminCode ?? body.admin_code;
  const accessCode = typeof accessValue === 'string' ? accessValue.trim() : '';
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  const customerIds = Array.isArray(body.customer_ids)
    ? [...new Set(body.customer_ids.filter(value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)))]
    : [];
  if (!isValidRestaurantSlug(slug) || !accessCode || !isBoundedString(accessCode, 256) ||
      !title || title.length > 120 || !message || message.length > 500 ||
      !customerIds.length || customerIds.length > 500 || customerIds.length !== body.customer_ids.length) {
    return jsonResponse(400, { error: 'Restoran, admin kodu, müştəri seçimi, 120 simvoldan qısa başlıq və 500 simvoldan qısa mesaj tələb olunur.' });
  }

  const vapid = getVapidConfig();
  if (!vapid) return jsonResponse(503, { error: 'Mesaj göndərmək üçün bildiriş xidməti Netlify mühitində qurulmayıb.', code: 'PUSH_NOT_CONFIGURED' });

  try {
    const { url, key } = getSupabaseConfig();
    const restaurants = await sbFetch(url, key,
      `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=id,parent_restaurant_id,slug,name,admin_code&limit=1`);
    const restaurant = restaurants?.[0];
    if (!restaurant || !String(restaurant.admin_code || '').trim() ||
        !constantTimeEqual(String(restaurant.admin_code).trim(), accessCode)) {
      return jsonResponse(401, { error: 'Admin kodu yanlışdır.' });
    }

    const accountRestaurantId = restaurant.parent_restaurant_id || restaurant.id;
    const cards = await sbFetch(url, key,
      `loyalty_cards?restaurant_id=eq.${encodeURIComponent(accountRestaurantId)}&visitor_token=in.(${customerIds.join(',')})&select=visitor_token&limit=500`);
    const validCustomerIds = [...new Set((cards || []).map(card => card.visitor_token))];
    if (validCustomerIds.length !== customerIds.length) return jsonResponse(400, { error: 'Seçilmiş müştərilər bu restorana aid deyil.' });

    const subscriptions = await loadSubscriptions(url, key, accountRestaurantId, customerIds);
    if (!subscriptions.length) return jsonResponse(200, { ok: true, total: 0, sent: 0, failed: 0, removed: 0 });

    webPush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
    const payload = JSON.stringify({
      title,
      body: message,
      url: `./index.html?slug=${encodeURIComponent(restaurant.slug)}`,
      tag: `daimi-${restaurant.slug}`
    });
    let sent = 0;
    let failed = 0;
    const expiredIds = [];
    const failureReasons = {};

    for (let offset = 0; offset < subscriptions.length; offset += 25) {
      const batch = subscriptions.slice(offset, offset + 25);
      const results = await Promise.all(batch.map(async row => {
        try {
          await webPush.sendNotification(row.subscription, payload, { TTL: 86400, urgency: 'normal' });
          return { id: row.id, ok: true };
        } catch (error) {
          return { id: row.id, ok: false, statusCode: Number(error.statusCode) || 0 };
        }
      }));
      for (const result of results) {
        if (result.ok) sent += 1;
        else {
          failed += 1;
          const reason = String(result.statusCode || 'network_error');
          failureReasons[reason] = (failureReasons[reason] || 0) + 1;
          if (result.statusCode === 404 || result.statusCode === 410) expiredIds.push(result.id);
        }
      }
    }

    if (expiredIds.length) {
      try {
        await sbFetch(url, key,
          `push_subscriptions?id=in.(${expiredIds.join(',')})&restaurant_id=eq.${encodeURIComponent(accountRestaurantId)}`,
          { method: 'DELETE' });
      } catch (error) {
        console.warn('Expired push subscriptions could not be removed:', error.code || error.message);
      }
    }

    return jsonResponse(200, {
      ok: true,
      total: subscriptions.length,
      sent,
      failed,
      removed: expiredIds.length,
      failureReasons
    });
  } catch (error) {
    console.error('broadcast-push error:', error);
    const missingTable = ['42P01', '42703', 'PGRST205'].includes(error.code);
    return jsonResponse(missingTable ? 503 : 500, {
      error: missingTable
        ? 'Bildiriş abunəlikləri üçün push_subscriptions migration-larını Supabase-də tətbiq edin.'
        : 'Seçilmiş müştərilərə mesaj göndərmək mümkün olmadı.',
      code: missingTable ? 'PUSH_SCHEMA_MISSING' : 'SERVER_ERROR'
    });
  }

  }
}

const service = new BroadcastPushService();
exports.handler = secureHandler('broadcast-push', {
  limit: 40,
  windowSeconds: 300,
  maxBodyBytes: 65536,
  preserveServerErrorResponse: true
}, event => service.execute(event));

exports.Service = BroadcastPushService;
