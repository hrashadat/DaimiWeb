const { SupabaseRepository } = require('../repositories/supabase-repository');
const { isValidRestaurantSlug, parseJsonObject } = require('../lib/request');
const { getSupabaseConfig, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');
const { normalizePushSubscription } = require('../lib/push');

function jsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    body: JSON.stringify(payload)
  };
}

class PushSubscriptionService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
  const body = parseJsonObject(event.body);
  if (!body) return jsonResponse(400, { error: 'Sorğu məlumatı etibarsızdır.' });
  const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
  const customerId = typeof body.customer_id === 'string' ? body.customer_id.trim() : '';
  const isDelete = event.httpMethod === 'DELETE';
  const subscription = isDelete ? null : normalizePushSubscription(body.subscription);
  const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
  if (!isValidRestaurantSlug(slug) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(customerId) || (isDelete ? !/^https:\/\/.{8,2040}$/.test(endpoint) : !subscription)) {
    return jsonResponse(400, { error: 'Restoran, müştəri və etibarlı push abunəliyi tələb olunur.' });
  }

  try {
    const { url, key } = getSupabaseConfig();
    const restaurants = await sbFetch(url, key,
      `restaurants?slug=eq.${encodeURIComponent(slug)}${isDelete ? '' : '&is_active=eq.true'}&select=id,parent_restaurant_id&limit=1`);
    const restaurant = restaurants?.[0];
    if (!restaurant) return jsonResponse(404, { error: 'Restoran tapılmadı.' });
    const accountRestaurantId = restaurant.parent_restaurant_id || restaurant.id;
    const cards = await sbFetch(url, key,
      `loyalty_cards?restaurant_id=eq.${encodeURIComponent(accountRestaurantId)}&visitor_token=eq.${encodeURIComponent(customerId)}&select=id&limit=1`);
    if (!cards?.[0] && !isDelete) return jsonResponse(404, { error: 'Müştəri kartı bu restoranda tapılmadı.' });

    if (isDelete) {
      await sbFetch(url, key, `push_subscriptions?restaurant_id=eq.${encodeURIComponent(accountRestaurantId)}&customer_id=eq.${encodeURIComponent(customerId)}&endpoint=eq.${encodeURIComponent(endpoint)}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' }
      });
      return jsonResponse(200, { ok: true });
    }

    await sbFetch(url, key, 'push_subscriptions?on_conflict=restaurant_id%2Cendpoint', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([{
        restaurant_id: accountRestaurantId,
        customer_id: customerId,
        endpoint: subscription.endpoint,
        subscription,
        updated_at: new Date().toISOString()
      }])
    });
    return jsonResponse(200, { ok: true });
  } catch (error) {
    console.error('push-subscription error:', error);
    const missingTable = ['42P01', '42703', 'PGRST205'].includes(error.code);
    return jsonResponse(missingTable ? 503 : 500, {
      error: missingTable
        ? 'Bildiriş abunəlikləri üçün push_subscriptions migration-larını Supabase-də tətbiq edin.'
        : 'Bildiriş abunəliyini yadda saxlamaq mümkün olmadı.',
      code: missingTable ? 'PUSH_SCHEMA_MISSING' : 'SERVER_ERROR'
    });
  }

  }
}

const service = new PushSubscriptionService();
exports.handler = secureHandler('push-subscription', {
  limit: 30,
  windowSeconds: 60,
  methods: ['POST', 'DELETE'],
  maxBodyBytes: 16384,
  preserveServerErrorResponse: true
}, event => service.execute(event));

exports.Service = PushSubscriptionService;
