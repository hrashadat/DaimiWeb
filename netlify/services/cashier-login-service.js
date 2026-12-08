const { SupabaseRepository } = require('../repositories/supabase-repository');
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const { constantTimeEqual, isValidRestaurantSlug, isWeakPin, parseJsonObject } = require('../lib/request');
const { getSupabaseConfig, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');

class CashierLoginService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }
  try {
    const body = parseJsonObject(event.body);
    if (!body) {
      return { statusCode: 400, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Sorğu məlumatı etibarsızdır.' }) };
    }
    const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    const pin = typeof body.pin === 'string' ? body.pin.trim() : '';
    if (!isValidRestaurantSlug(slug)) {
      return { statusCode: 400, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Sorğu məlumatı etibarsızdır.' }) };
    }
    if (!/^\d{4}$/.test(pin)) {
      return { statusCode: 400, headers: JSON_HEADERS, body: JSON.stringify({ error: 'PİN kod 4 rəqəm olmalıdır.' }) };
    }

    const { url, key } = getSupabaseConfig();
    let rows;
    let stampThemeAvailable = true;
    try {
      rows = await sbFetch(
        url,
        key,
        `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=id,slug,name,parent_restaurant_id,pin_code,stamp_goal,stamp_card_theme,reward_text,bonus_mode_text,about,address,phone,instagram,menu_json,bonus_mode,bonus_fixed_amount,bonus_percent`
      );
    } catch (error) {
      if (!['42703', 'PGRST204'].includes(error.code)) throw error;
      stampThemeAvailable = false;
      rows = await sbFetch(
        url,
        key,
        `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=id,slug,name,parent_restaurant_id,pin_code,stamp_goal,reward_text,about,address,phone,instagram,menu_json,bonus_mode,bonus_fixed_amount,bonus_percent`
      );
    }
    const restaurant = rows?.[0];
    if (!restaurant) {
      return { statusCode: 404, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Restoran tapılmadı.' }) };
    }
    if (isWeakPin(String(restaurant.pin_code || '').trim()) || !constantTimeEqual(String(restaurant.pin_code || '').trim(), pin)) {
      return { statusCode: 401, headers: JSON_HEADERS, body: JSON.stringify({ error: 'PİN kod yanlışdır.' }) };
    }
    if (restaurant.parent_restaurant_id) {
      const owners = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(restaurant.parent_restaurant_id)}&select=stamp_goal,stamp_card_theme,reward_text,bonus_mode_text,bonus_mode,bonus_fixed_amount,bonus_percent&limit=1`);
      const owner = owners?.[0];
      if (!owner) return { statusCode: 503, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Filialın əsas restoran ayarları tapılmadı.' }) };
      Object.assign(restaurant, owner);
    }
    const { pin_code, ...safeRestaurant } = restaurant;
    if (!stampThemeAvailable) safeRestaurant.stamp_card_theme = 'amber';
    return {
      statusCode: 200,
      headers: { ...JSON_HEADERS, 'Cache-Control': 'no-store' },
      body: JSON.stringify({ restaurant: safeRestaurant })
    };

  } catch (err) {
    console.error('cashier-login error:', err);
    return { statusCode: 500, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Server xətası: ' + err.message }) };
  }

  }
}

const service = new CashierLoginService();
exports.handler = event => service.execute(event);

exports.handler = secureHandler('cashier-login', { limit: 5, windowSeconds: 300 }, exports.handler);

exports.Service = CashierLoginService;
