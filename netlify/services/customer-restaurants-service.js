const { SupabaseRepository } = require('../repositories/supabase-repository');
const { getSupabaseConfig, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');
const { isValidUuid, encodeQueryValue } = require('../lib/request');
const { normalizeCard } = require('../lib/loyalty');

class CustomerRestaurantsService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
  const customerId = String(event.queryStringParameters?.customerId || '').trim();
  if (!isValidUuid(customerId)) return { statusCode: 400, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Hesab məlumatı yanlışdır.' }) };
  try {
    const { url, key } = getSupabaseConfig();
    const profiles = await sbFetch(url, key, `customers?id=eq.${encodeQueryValue(customerId)}&select=id,phone,first_name,last_name&limit=1`);
    const profile = profiles?.[0];
    if (!profile?.phone) return { statusCode: 404, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Hesab tapılmadı.' }) };
    const [linked, customerCards] = await Promise.all([
      sbFetch(url, key, `customers?phone=eq.${encodeQueryValue(profile.phone)}&select=id,restaurant_id`),
      sbFetch(url, key, `loyalty_cards?visitor_token=eq.${encodeQueryValue(customerId)}&select=restaurant_id`)
    ]);
    const ids = [...new Set([
      ...(linked || []).map(row => row.restaurant_id),
      ...(customerCards || []).map(row => row.restaurant_id)
    ].filter(Boolean))];
    const registeredRestaurants = ids.length
      ? await sbFetch(url, key, `restaurants?id=in.(${ids.map(encodeQueryValue).join(',')})&select=id,slug`)
      : [];
    const result = [];
    for (const id of ids) {
      const [restaurants, cards] = await Promise.all([
        sbFetch(url, key, `restaurants?id=eq.${encodeQueryValue(id)}&is_active=eq.true&is_paid=eq.true&payment_status=eq.active&select=id,slug,name,address,lat,lng,about,stamp_goal,stamp_card_theme,reward_text,bonus_description,bonus_mode,bonus_mode_text,bonus_fixed_amount,bonus_percent,phone,instagram`),
        sbFetch(url, key, `loyalty_cards?restaurant_id=eq.${encodeQueryValue(id)}&visitor_token=eq.${encodeQueryValue(customerId)}&select=id,stamps_count,reward_unlocked,last_stamped_at,total_spent,bonus_balance,bonus_carryover`)
      ]);
      if (restaurants?.[0]) result.push({ restaurant: restaurants[0], card: normalizeCard(restaurants[0], cards?.[0] || {}) });
    }
    let messages = [];
    if (ids.length) {
      try {
        messages = await sbFetch(url, key, `campaign_logs?customer_id=eq.${encodeQueryValue(customerId)}&expires_at=gt.${encodeQueryValue(new Date().toISOString())}&select=id,restaurant_id,message,offer_name,offer_type,offer_code,created_at,expires_at&order=created_at.desc&limit=100`);
      } catch (error) {
        if (['42703', 'PGRST204'].includes(error.code)) {
          try {
            messages = await sbFetch(url, key, `campaign_logs?customer_id=eq.${encodeQueryValue(customerId)}&expires_at=gt.${encodeQueryValue(new Date().toISOString())}&select=id,restaurant_id,message,created_at,expires_at&order=created_at.desc&limit=100`);
          } catch (fallbackError) {
            if (!['42703', '42P01', 'PGRST204', 'PGRST205'].includes(fallbackError.code)) throw fallbackError;
            console.warn('customer-restaurants: campaign messages are unavailable until the campaign schema is applied.', fallbackError.code);
          }
        } else if (['42P01', 'PGRST205'].includes(error.code)) {
          console.warn('customer-restaurants: campaign messages are unavailable until the campaign schema is applied.', error.code);
        } else throw error;
      }
    }
    const restaurantsById = new Map(result.map(item => [item.restaurant.id, item.restaurant]));
    const offers = (messages || []).filter(item => item.message && restaurantsById.has(item.restaurant_id)).map(item => ({
      id: item.id,
      restaurant_name: restaurantsById.get(item.restaurant_id)?.name || 'Restoran',
      message: item.message,
      offer_name: item.offer_name || '',
      offer_type: item.offer_type || '',
      offer_code: item.offer_code || '',
      created_at: item.created_at || null,
      expires_at: item.expires_at || null
    }));
    return { statusCode: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ restaurants: result, offers, registered_slugs: (registeredRestaurants || []).map(row => row.slug).filter(Boolean) }) };
  } catch (error) {
    console.error('customer-restaurants error:', error.code || error.message);
    return { statusCode: 500, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Restoran kartlarını yükləmək mümkün olmadı.' }) };
  }

  }
}

const service = new CustomerRestaurantsService();
exports.handler = secureHandler('customer-restaurants', { methods: ['GET'], limit: 60, windowSeconds: 60 }, event => service.execute(event));

exports.Service = CustomerRestaurantsService;
