const { SupabaseRepository } = require('../repositories/supabase-repository');
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const { normalizeCard } = require('../lib/loyalty');
const { constantTimeEqual, isBoundedString, isValidRestaurantSlug, parseJsonObject } = require('../lib/request');
const { getSupabaseConfig, getSupabaseErrorMessage, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');

async function loadAll(url, key, resource, query, pageSize = 500, fetcher = sbFetch) {
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await fetcher(url, key, `${resource}?${query}&limit=${pageSize}&offset=${offset}`);
    rows.push(...(page || []));
    if (!page || page.length < pageSize) return rows;
  }
}

class AdminCustomersService {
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
    const accessCodeValue = body.accessCode ?? body.adminCode ?? body.admin_code;
    const accessCode = typeof accessCodeValue === 'string' ? accessCodeValue.trim() : '';
    if (!isValidRestaurantSlug(slug) || !accessCode || !isBoundedString(accessCode, 256)) {
      return { statusCode: 400, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Restoran, admin kodu və personel PİN kodu tələb olunur.' }) };
    }

    const { url, key } = getSupabaseConfig();
    const restaurants = await sbFetch(
      url,
      key,
      `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=id,admin_code,pin_code,stamp_goal,bonus_mode,bonus_fixed_amount,bonus_percent`
    );
    const restaurant = restaurants?.[0];
    if (!restaurant) {
      return { statusCode: 404, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Restoran tapılmadı.' }) };
    }
    if (!String(restaurant.admin_code || '').trim()) {
      return { statusCode: 403, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Bu restoran üçün admin giriş kodu təyin edilməyib.', code: 'ADMIN_CODE_NOT_CONFIGURED' }) };
    }
    if (!constantTimeEqual(String(restaurant.admin_code || '').trim(), accessCode)) {
      return { statusCode: 401, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Admin giriş kodu yanlışdır.' }) };
    }

    const [customers, cards] = await Promise.all([
      loadAll(url, key, 'customers', `restaurant_id=eq.${encodeURIComponent(restaurant.id)}&select=id,account_name,first_name,last_name,phone,created_at&order=created_at.desc,id.desc`, 500, sbFetch),
      loadAll(url, key, 'loyalty_cards', `restaurant_id=eq.${encodeURIComponent(restaurant.id)}&select=visitor_token,stamps_count,reward_unlocked,bonus_balance,bonus_carryover,total_spent,last_stamped_at&order=id.asc`, 500, sbFetch)
    ]);
    const customerIds = (customers || []).map(customer => customer.id).filter(Boolean);
    let subscribedCustomerIds = new Set();
    if (customerIds.length) {
      try {
        for (let offset = 0; offset < customerIds.length; offset += 200) {
          const batch = customerIds.slice(offset, offset + 200);
          const subscriptions = await sbFetch(url, key,
            `push_subscriptions?restaurant_id=eq.${encodeURIComponent(restaurant.id)}&customer_id=in.(${batch.join(',')})&select=customer_id&limit=5000`);
          for (const subscription of subscriptions || []) if (subscription.customer_id) subscribedCustomerIds.add(subscription.customer_id);
        }
      } catch (pushStatusError) {
        console.warn('Customer push subscription status unavailable:', pushStatusError.code || pushStatusError.message);
      }
    }
    const cardsByCustomerId = new Map((cards || []).map(card => [card.visitor_token, card]));
    return {
      statusCode: 200,
      headers: { ...JSON_HEADERS, 'Cache-Control': 'no-store' },
      body: JSON.stringify({
        customers: (customers || []).map(customer => ({
          ...customer,
          full_name: [customer.first_name, customer.last_name].filter(Boolean).join(' ') || customer.account_name || '—',
          push_subscribed: subscribedCustomerIds.has(customer.id),
          card: normalizeCard(
            restaurant,
            cardsByCustomerId.get(customer.id) || {
              stamps_count: 0,
              reward_unlocked: false,
              bonus_balance: 0,
              bonus_carryover: 0,
              total_spent: 0
            }
          )
        }))
      })
    };

  } catch (err) {
    console.error('admin-customers error:', err);
    return {
      statusCode: ['42703', '42P01', 'PGRST204'].includes(err.code) ? 503 : 500,
      headers: JSON_HEADERS,
      body: JSON.stringify({ error: getSupabaseErrorMessage(err), code: err.code || 'SERVER_ERROR' })
    };
  }

  }
}

const service = new AdminCustomersService();
exports.handler = event => service.execute(event);

exports.handler = secureHandler('admin-customers', {
  limit: 30,
  preserveServerErrorResponse: true
}, exports.handler);

exports.Service = AdminCustomersService;
