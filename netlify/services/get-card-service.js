const { SupabaseRepository } = require('../repositories/supabase-repository');
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const { normalizeCard } = require('../lib/loyalty');
const { secureHandler } = require('../lib/security');
const { isValidRestaurantSlug, isValidUuid } = require('../lib/request');

function getSupabaseConfig() {
  const rawUrl = (process.env.SUPABASE_URL || '').trim();
  const markdownMatch = rawUrl.match(/\((https?:\/\/[^)]+)\)/);
  const url = (markdownMatch ? markdownMatch[1] : rawUrl)
    .replace(/^\[|\]$/g, '')
    .replace(/\/+$/, '');
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!url || !key) {
    throw new Error('SUPABASE_URL və ya SUPABASE_SERVICE_ROLE_KEY təyin edilməyib.');
  }
  return { url, key };
}

async function sbFetch(url, key, path, options = {}) {
  const res = await fetch(`${url}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!res.ok) {
    const error = new Error((data && (data.message || data.error)) || `Supabase xətası (${res.status})`);
    error.status = res.status;
    error.code = data && data.code;
    error.details = data && data.details;
    error.hint = data && data.hint;
    throw error;
  }
  return data;
}

class GetCardService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    // This endpoint has a legacy-compatible Supabase adapter with the same
    // response handling as before the service extraction.
  try {
    if (event.httpMethod !== 'GET') {
      return {
        statusCode: 405,
        headers: JSON_HEADERS,
        body: JSON.stringify({ error: 'Method Not Allowed' })
      };

    }

    const slug = typeof event.queryStringParameters?.slug === 'string'
      ? event.queryStringParameters.slug.trim().toLowerCase()
      : '';
    const visitorToken = typeof event.queryStringParameters?.visitorToken === 'string'
      ? event.queryStringParameters.visitorToken.trim()
      : '';
    if (!isValidRestaurantSlug(slug) || (visitorToken && !isValidUuid(visitorToken))) {
      return { statusCode: 400, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Sorğu məlumatı etibarsızdır.' }) };
    }
    const { url, key } = getSupabaseConfig();

    let restaurants;
    try {
      restaurants = await sbFetch(
        url,
        key,
        `restaurants?slug=eq.${encodeURIComponent(slug)}&select=id,parent_restaurant_id,slug,name,is_active,stamp_goal,stamp_card_theme,reward_text,bonus_description,bonus_mode_text,is_paid,payment_status,about,address,phone,instagram,menu_json,bonus_mode,bonus_fixed_amount,bonus_percent`
      );
    } catch (error) {
      if (!['42703', 'PGRST204'].includes(error.code)) throw error;
      const payment = await sbFetch(url, key,
        `restaurants?slug=eq.${encodeURIComponent(slug)}&select=is_paid,payment_status&limit=1`);
      restaurants = await sbFetch(
        url,
        key,
        `restaurants?slug=eq.${encodeURIComponent(slug)}&select=id,slug,name,is_active,stamp_goal,reward_text,about,address,phone,instagram,menu_json,bonus_mode,bonus_fixed_amount,bonus_percent`
      );
      if (restaurants?.[0] && payment?.[0]) Object.assign(restaurants[0], payment[0]);
    }

    const restaurant = restaurants?.[0];
    if (!restaurant) {
      return {
        statusCode: 404,
        headers: JSON_HEADERS,
        body: JSON.stringify({ error: 'Restoran tapılmadı.' })
      };

    }
    if (restaurant.is_paid === false || ['inactive', 'suspended'].includes(String(restaurant.payment_status || '').toLowerCase())) {
      return { statusCode: 402, headers: { ...JSON_HEADERS, 'Cache-Control': 'no-store' }, body: JSON.stringify({ error: 'Bu restoranın xidməti müvəqqəti dayandırılıb. Ödəniş gözlənilir.', code: 'PAYMENT_REQUIRED' }) };
    }
    if (restaurant.is_active === false) return { statusCode: 404, headers: { ...JSON_HEADERS, 'Cache-Control': 'no-store' }, body: JSON.stringify({ error: 'Restoran tapılmadı.' }) };

    let cardRestaurantId = restaurant.id;
    let cardRestaurant = restaurant;
    if (restaurant.parent_restaurant_id) {
      const parents = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(restaurant.parent_restaurant_id)}&select=id,stamp_goal,bonus_mode,bonus_mode_text,bonus_fixed_amount,bonus_percent,reward_text,bonus_description,stamp_card_theme&limit=1`);
      if (parents?.[0]) { cardRestaurantId = parents[0].id; cardRestaurant = { ...restaurant, ...parents[0], slug: restaurant.slug, name: restaurant.name, address: restaurant.address }; }
    }
    let card = {
      stamps_count: 0,
      reward_unlocked: false,
      total_spent: 0,
      bonus_balance: 0,
      bonus_carryover: 0
    };

    if (visitorToken) {
      const cards = await sbFetch(
        url,
        key,
        `loyalty_cards?restaurant_id=eq.${encodeURIComponent(cardRestaurantId)}&visitor_token=eq.${encodeURIComponent(visitorToken)}&select=id,stamps_count,reward_unlocked,last_stamped_at,total_spent,bonus_balance,bonus_carryover`
      );
      if (cards?.[0]) card = normalizeCard(cardRestaurant, cards[0]);
    }

    return {
      statusCode: 200,
      headers: {
        ...JSON_HEADERS,
        'Cache-Control': 'no-store'
      },
      body: JSON.stringify({ restaurant, card })
    };
  } catch (err) {
    console.error('get-card error:', {
      status: err.status || null,
      code: err.code || null,
      message: err.message || 'Naməlum xəta.',
      details: err.details || null,
      hint: err.hint || null,
      cause: err.cause?.code || err.cause?.message || null
    });
    const causeMsg = err?.cause?.code || err?.cause?.message || '';
    return {
      statusCode: 500,
      headers: JSON_HEADERS,
      body: JSON.stringify({
        error: 'Server xətası: ' + err.message + (causeMsg ? ` (${causeMsg})` : '')
      })
    };
  }

  }
}

const service = new GetCardService();
exports.handler = event => service.execute(event);

exports.handler = secureHandler('get-card', { methods: ['GET'], limit: 120 }, exports.handler);

exports.Service = GetCardService;
