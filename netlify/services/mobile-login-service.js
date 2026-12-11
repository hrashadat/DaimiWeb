const { SupabaseRepository } = require('../repositories/supabase-repository');
const { AuthService } = require('../lib/customer-credentials');
const { getSupabaseConfig, getSupabaseErrorMessage, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');
const { normalizeAzerbaijanPhone } = require('../lib/phone');

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: { ...JSON_HEADERS, 'Cache-Control': 'no-store' },
    body: JSON.stringify(body)
  };
}

class MobileLoginService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
    const authService = new AuthService({ repository: this.repository });
    const getCustomerColumns = (...args) => authService.getCustomerColumns(...args);
    const resolveCustomerSchemaColumns = (...args) => authService.resolveCustomerSchemaColumns(...args);
    const verifyAccessCode = (...args) => authService.verifyAccessCode(...args);
    const hashAccessCode = (...args) => authService.hashAccessCode(...args);
    const isValidAccessCode = (...args) => authService.isValidAccessCode(...args);
    const normalizeAccountName = (...args) => authService.normalizeAccountName(...args);
    const isValidAccountName = (...args) => authService.isValidAccountName(...args);

  if (event.httpMethod !== 'POST') return jsonResponse(405, { error: 'Method Not Allowed' });

  try {
    const body = parseJsonObject(event.body);
    if (!body) return jsonResponse(400, { error: 'Sorğu məlumatı etibarsızdır.' });

    const phone = normalizeAzerbaijanPhone(typeof body.phone === 'string' ? body.phone : '');
    const password = typeof body.password === 'string' ? body.password : '';
    if (!phone) return jsonResponse(400, { error: 'Telefon nömrəsi tələb olunur.' });
    if (!isValidAccessCode(password)) return jsonResponse(400, { error: 'Şifrə 4–32 simvoldan ibarət olmalıdır.' });

    const { url, key } = getSupabaseConfig();
    const customerColumns = await getCustomerColumns(url, key);
    const { accountColumn, credentialColumns } = resolveCustomerSchemaColumns(customerColumns);
    if (!customerColumns.has('phone')) throw new Error('customers cədvəlində phone sütunu yoxdur.');

    const selectColumns = [...new Set([
      'id', 'restaurant_id', accountColumn, ...credentialColumns,
      ...['first_name', 'last_name', 'phone'].filter(column => customerColumns.has(column))
    ])];
    const candidates = [...new Set([phone, `+994${phone}`, `0${phone}`])];
    const matchesById = new Map();
    for (const candidate of candidates) {
      const rows = await sbFetch(url, key,
        `customers?phone=eq.${encodeQueryValue(candidate)}&select=${selectColumns.join(',')}`);
      for (const row of rows || []) matchesById.set(row.id, row);
    }

    const matchedCustomers = [];
    for (const customer of matchesById.values()) {
      for (const column of credentialColumns) {
        if (customer[column] && await verifyAccessCode(password, customer[column])) {
          matchedCustomers.push(customer);
          break;
        }
      }
    }
    if (!matchedCustomers.length) return jsonResponse(401, { error: 'Telefon nömrəsi və ya şifrə yanlışdır.' });

    const restaurantIds = [...new Set(matchedCustomers.map(customer => customer.restaurant_id))];
    const restaurantIdsQuery = restaurantIds.map(id => encodeQueryValue(id)).join(',');
    let restaurants;
    try {
      restaurants = await sbFetch(url, key,
        `restaurants?id=in.(${restaurantIdsQuery})&select=id,slug,name,stamp_goal,reward_text,bonus_mode_text,bonus_mode,bonus_fixed_amount,bonus_percent,address,lat,lng`);
    } catch (error) {
      if (!['42703', 'PGRST204'].includes(error.code) || !/bonus_mode_text/i.test(error.message || '')) throw error;
      restaurants = await sbFetch(url, key,
        `restaurants?id=in.(${restaurantIdsQuery})&select=id,slug,name,stamp_goal,reward_text,bonus_mode,bonus_fixed_amount,bonus_percent,address,lat,lng`);
    }
    const restaurantsById = new Map((restaurants || []).map(restaurant => [restaurant.id, restaurant]));

    const customerCards = await Promise.all(matchedCustomers.map(async customer => {
      const restaurant = restaurantsById.get(customer.restaurant_id);
      if (!restaurant) return null;
      await new CustomerCardRepository({ repository: this.repository }).ensure(url, key, restaurant.id, customer.id);
      const cards = await sbFetch(url, key,
        `loyalty_cards?restaurant_id=eq.${encodeQueryValue(restaurant.id)}&visitor_token=eq.${encodeQueryValue(customer.id)}&select=id,stamps_count,reward_unlocked,last_stamped_at,total_spent,bonus_balance,bonus_carryover`);
      const card = cards?.[0];
      if (!card) return null;
      const normalizedCard = normalizeCard(restaurant, card);
      const resolvedAccountName = customer[accountColumn] || phone;
      return {
        customer: {
          id: customer.id,
          account_name: resolvedAccountName,
          first_name: customer.first_name || resolvedAccountName,
          last_name: customer.last_name || '',
          phone: customer.phone || null
        },
        restaurant: {
          id: restaurant.id,
          slug: restaurant.slug,
          name: restaurant.name,
          address: restaurant.address ?? null,
          lat: restaurant.lat ?? null,
          lng: restaurant.lng ?? null
        },
        card: normalizedCard,
        stamp_goal: Number(restaurant.stamp_goal) || 5,
        bonus_balance: normalizedCard.bonus_balance
      };
    }));

    return jsonResponse(200, { cards: customerCards.filter(Boolean) });
  } catch (error) {
    console.error('mobile-login error:', error);
    return jsonResponse(['42703', '42P01', 'PGRST204'].includes(error.code) ? 503 : 500, {
      error: getSupabaseErrorMessage(error),
      code: error.code || 'SERVER_ERROR'
    });
  }

  }
}

const service = new MobileLoginService();
exports.handler = event => service.execute(event);

exports.handler = secureHandler('mobile-login', {
  limit: 8,
  windowSeconds: 300,
  preserveServerErrorResponse: true
}, exports.handler);

exports.Service = MobileLoginService;
