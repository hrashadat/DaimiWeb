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

class CustomerLoginService {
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

  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Method Not Allowed' });
  }

  try {
    const body = parseJsonObject(event.body);
    if (!body) {
      return jsonResponse(400, { error: 'Sorğu məlumatı etibarsızdır.' });
    }

    const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    const accountName = typeof body.account_name === 'string' ? body.account_name.trim() : '';
    const accessCode = typeof body.access_code === 'string' ? body.access_code : '';
    const rawPhone = typeof body.phone === 'string' ? body.phone : '';
    const phone = normalizeAzerbaijanPhone(rawPhone);
    const legacyToken = typeof body.legacy_visitor_token === 'string' ? body.legacy_visitor_token.trim() : '';
    if (!isValidRestaurantSlug(slug) || legacyToken.length > 180) {
      return jsonResponse(400, { error: 'Sorğu məlumatı etibarsızdır.' });
    }
    if (!phone && !accountName) return jsonResponse(400, { error: 'Telefon nömrəsi və giriş kodu tələb olunur.' });
    if (!isValidAccessCode(accessCode)) {
      return jsonResponse(400, { error: 'Kod 4–32 simvoldan ibarət olmalıdır.' });
    }

    const { url, key } = getSupabaseConfig();
    const restaurants = await sbFetch(
      url,
      key,
      `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=id,stamp_goal,bonus_mode,bonus_fixed_amount,bonus_percent`
    );
    const restaurant = restaurants?.[0];
    if (!restaurant) {
      return jsonResponse(404, { error: 'Restoran tapılmadı.' });
    }

    const customerColumns = await getCustomerColumns(url, key);
    const { accountColumn, credentialColumns } = resolveCustomerSchemaColumns(customerColumns);
    const selectColumns = [
      'id',
      accountColumn,
      ...credentialColumns,
      ...['first_name', 'last_name', 'phone'].filter(column => customerColumns.has(column))
    ];

    let customer = [];
    if (phone && customerColumns.has('phone')) {
      const candidates = [...new Set([phone, `+994${phone}`, `0${phone}`])];
      for (const candidate of candidates) {
        const matches = await sbFetch(url, key, `customers?phone=eq.${encodeQueryValue(candidate)}&select=${selectColumns.join(',')}&limit=20`);
        customer.push(...(matches || []));
      }
    } else if (accountName) {
      const { accountColumn } = resolveCustomerSchemaColumns(customerColumns);
      const matches = await sbFetch(url, key, `customers?${accountColumn}=eq.${encodeQueryValue(accountName)}&select=${selectColumns.join(',')}&limit=20`);
      customer = matches || [];
    }
    let codeMatches = false;
    const candidates = customer;
    customer = null;
    for (const candidate of candidates) {
      for (const column of credentialColumns) if (candidate[column] && await verifyAccessCode(accessCode, candidate[column])) { customer = candidate; codeMatches = true; break; }
      if (codeMatches) break;
    }
    if (!customer || !codeMatches) {
      return jsonResponse(401, { error: 'Telefon nömrəsi və ya kod yanlışdır.' });
    }

    await new CustomerCardRepository({ repository: this.repository }).ensure(url, key, restaurant.id, customer.id, legacyToken);
    const cards = await sbFetch(
      url,
      key,
      `loyalty_cards?restaurant_id=eq.${encodeURIComponent(restaurant.id)}&visitor_token=eq.${encodeURIComponent(customer.id)}&select=id,stamps_count,reward_unlocked,last_stamped_at,total_spent,bonus_balance,bonus_carryover`
    );
    const card = cards?.[0];
    if (!card) throw new Error('Müştəri kartı hazırlana bilmədi.');

    const resolvedAccountName = customer.account_name || customer.username || phone || accountName;
    return jsonResponse(200, {
      customer: {
        id: customer.id,
        account_name: resolvedAccountName,
        first_name: customer.first_name || resolvedAccountName,
        last_name: customer.last_name || '',
        phone: customer.phone || null
      },
      card: normalizeCard(restaurant, card)
    });
  } catch (error) {
    console.error('customer-login error:', error);
    return jsonResponse(['42703', '42P01', 'PGRST204'].includes(error.code) ? 503 : 500, {
      error: getSupabaseErrorMessage(error),
      code: error.code || 'SERVER_ERROR'
    });
  }

  }
}

const service = new CustomerLoginService();
exports.handler = event => service.execute(event);

exports.handler = secureHandler('customer-login', {
  limit: 8,
  windowSeconds: 300,
  preserveServerErrorResponse: true
}, exports.handler);

exports.Service = CustomerLoginService;
