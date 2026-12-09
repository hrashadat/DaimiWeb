const { SupabaseRepository } = require('../repositories/supabase-repository');
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const { normalizeCard } = require('../lib/loyalty');
const { constantTimeEqual, isValidRestaurantSlug, isValidUuid, isWeakPin, parseJsonObject } = require('../lib/request');
const { getSupabaseConfig, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');

async function findCustomersForCashier(url, key, restaurant, query, fetcher) {
  const restaurantId = restaurant.id;
  const term = String(query || '').trim().replace(/[(),*]/g, ' ').replace(/\s+/g, ' ').slice(0, 80);
  const tokens = term.split(' ').filter(Boolean);
  if (term.length < 3 || !tokens.length) return [];

  const candidateIds = new Set();
  if (/^[0-9a-f-]{3,36}$/i.test(term)) {
    const idCards = await fetcher(url, key,
      `loyalty_cards?restaurant_id=eq.${encodeURIComponent(restaurantId)}&visitor_token=ilike.${encodeURIComponent(`${term}%`)}&select=visitor_token&limit=50`);
    for (const card of idCards || []) if (isValidUuid(card.visitor_token)) candidateIds.add(card.visitor_token);
  }

  let nameMatches = null;
  for (const token of tokens) {
    const filter = encodeURIComponent(`(first_name.ilike.*${token}*,last_name.ilike.*${token}*,account_name.ilike.*${token}*)`);
    const customers = await fetcher(url, key,
      `customers?or=${filter}&select=id&limit=100`);
    const ids = new Set((customers || []).map(customer => customer.id).filter(isValidUuid));
    nameMatches = nameMatches === null ? ids : new Set([...nameMatches].filter(id => ids.has(id)));
  }
  for (const id of nameMatches || []) candidateIds.add(id);
  if (!candidateIds.size) return [];

  const ids = [...candidateIds].slice(0, 50);
  const [customers, cards] = await Promise.all([
    fetcher(url, key, `customers?id=in.(${ids.map(encodeURIComponent).join(',')})&select=id,account_name,first_name,last_name,phone`),
    fetcher(url, key, `loyalty_cards?restaurant_id=eq.${encodeURIComponent(restaurantId)}&visitor_token=in.(${ids.map(encodeURIComponent).join(',')})&select=id,stamps_count,reward_unlocked,total_spent,bonus_balance,bonus_carryover,visitor_token`)
  ]);
  const customerById = new Map((customers || []).map(customer => [customer.id, customer]));
  return (cards || []).flatMap(card => {
    const customer = customerById.get(card.visitor_token);
    if (!customer) return [];
    const { visitor_token: _visitorToken, ...publicCard } = card;
    return [{ customer, card: normalizeCard(restaurant, publicCard) }];
  });
}

class CashierCustomerService {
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
    const customerId = typeof body.customer_id === 'string' ? body.customer_id.trim() : '';
    const customerQuery = typeof body.customer_query === 'string' ? body.customer_query.trim() : '';
    const cardId = typeof body.card_id === 'string' ? body.card_id.trim() : '';
    if (!isValidRestaurantSlug(slug) || (!customerQuery && !isValidUuid(customerId))) {
      return { statusCode: 400, headers: JSON_HEADERS, body: JSON.stringify({ error: 'QR kod etibarsızdır.' }) };
    }
    if (body.card_id !== undefined && !isValidUuid(cardId)) {
      return { statusCode: 400, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Kart ID-si etibarsızdır.' }) };
    }
    if (!/^\d{4}$/.test(pin)) {
      return { statusCode: 400, headers: JSON_HEADERS, body: JSON.stringify({ error: 'PİN kod 4 rəqəm olmalıdır.' }) };
    }
    if (!customerQuery && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(customerId)) {
      return { statusCode: 400, headers: JSON_HEADERS, body: JSON.stringify({ error: 'QR kod etibarsızdır.' }) };
    }
    const { url, key } = getSupabaseConfig();
    const restaurants = await sbFetch(
      url,
      key,
      `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=id,parent_restaurant_id,pin_code,stamp_goal,bonus_mode,bonus_fixed_amount,bonus_percent`
    );
    const restaurant = restaurants?.[0];
    if (!restaurant) {
      return { statusCode: 404, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Restoran tapılmadı.' }) };
    }
    if (isWeakPin(String(restaurant.pin_code || '').trim()) || !constantTimeEqual(String(restaurant.pin_code || '').trim(), pin)) {
      return { statusCode: 401, headers: JSON_HEADERS, body: JSON.stringify({ error: 'PİN kod yanlışdır.' }) };
    }
    const cardRestaurantId = restaurant.parent_restaurant_id || restaurant.id;
    let cardRestaurant = restaurant;
    if (restaurant.parent_restaurant_id) {
      const owners = await sbFetch(url, key,
        `restaurants?id=eq.${encodeURIComponent(cardRestaurantId)}&select=id,stamp_goal,bonus_mode,bonus_fixed_amount,bonus_percent&limit=1`);
      if (!owners?.[0]) return { statusCode: 503, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Filialın əsas restoran ayarları tapılmadı.' }) };
      cardRestaurant = owners[0];
    }
    if (customerQuery) {
      const matches = await findCustomersForCashier(url, key, cardRestaurant, customerQuery, sbFetch);
      return {
        statusCode: 200,
        headers: { ...JSON_HEADERS, 'Cache-Control': 'no-store' },
        body: JSON.stringify({ matches })
      };
    }
    const customers = await sbFetch(
      url,
      key,
      `customers?id=eq.${encodeURIComponent(customerId)}&select=id,account_name,first_name,last_name,phone`
    );
    const customer = customers?.[0];
    if (!customer) {
      return { statusCode: 404, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Müştəri tapılmadı.' }) };
    }
    const cards = await sbFetch(
      url,
      key,
      `loyalty_cards?${cardId ? `id=eq.${encodeURIComponent(cardId)}&` : ''}restaurant_id=eq.${encodeURIComponent(cardRestaurantId)}&visitor_token=eq.${encodeURIComponent(customer.id)}&select=id,stamps_count,reward_unlocked,total_spent,bonus_balance,bonus_carryover`
    );
    const card = cards?.[0];
    if (!card) {
      const otherCards = await sbFetch(url, key,
        `loyalty_cards?visitor_token=eq.${encodeURIComponent(customer.id)}&restaurant_id=neq.${encodeURIComponent(cardRestaurantId)}&select=id&limit=1`);
      if (otherCards?.[0]) {
        return { statusCode: 409, headers: { ...JSON_HEADERS, 'Cache-Control': 'no-store' }, body: JSON.stringify({ error: 'Bu QR kod başqa restorana aiddir. Bu restoranda xidmət almaq üçün müştəriyə məhz bu restoranın səhifəsindəki şəxsi QR kodunu açıb göstərməsini bildirin.', code: 'WRONG_RESTAURANT_QR' }) };
      }
      return { statusCode: 404, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Müştəri kartı tapılmadı.' }) };
    }
    return {
      statusCode: 200,
      headers: { ...JSON_HEADERS, 'Cache-Control': 'no-store' },
      body: JSON.stringify({ customer, card: normalizeCard(cardRestaurant, card) })
    };

  } catch (err) {
    console.error('cashier-customer error:', err);
    return { statusCode: 500, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Server xətası: ' + err.message }) };
  }

  }
}

const service = new CashierCustomerService();
exports.handler = event => service.execute(event);

exports.handler = secureHandler('cashier-customer', { limit: 60 }, exports.handler);

exports.Service = CashierCustomerService;
exports.findCustomersForCashier = findCustomersForCashier;
