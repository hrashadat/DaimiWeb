const { SupabaseRepository } = require('../repositories/supabase-repository');
const { CustomerCardRepository } = require('../lib/customer-cards');
const { getSupabaseConfig, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');
const { encodeQueryValue, isValidRestaurantSlug, isValidUuid, parseJsonObject } = require('../lib/request');

class CustomerJoinRestaurantService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
  const body = parseJsonObject(event.body);
  const customerId = typeof body?.customer_id === 'string' ? body.customer_id.trim() : '';
  const slug = typeof body?.slug === 'string' ? body.slug.trim().toLowerCase() : '';
  if (!isValidUuid(customerId) || !isValidRestaurantSlug(slug)) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Hesab və məkan məlumatı yanlışdır.' }) };
  }

  try {
    const { url, key } = getSupabaseConfig();
    const [customers, restaurants] = await Promise.all([
      sbFetch(url, key, `customers?id=eq.${encodeQueryValue(customerId)}&select=id&limit=1`),
      sbFetch(url, key, `restaurants?slug=eq.${encodeQueryValue(slug)}&is_active=eq.true&is_paid=eq.true&payment_status=eq.active&select=id,parent_restaurant_id&limit=1`)
    ]);
    const customer = customers?.[0];
    const restaurant = restaurants?.[0];
    if (!customer) return { statusCode: 404, body: JSON.stringify({ error: 'Hesab tapılmadı.' }) };
    if (!restaurant) return { statusCode: 404, body: JSON.stringify({ error: 'Məkan hazırda aktiv deyil.' }) };

    const cardRestaurantId = restaurant.parent_restaurant_id || restaurant.id;
    const existing = await sbFetch(url, key,
      `loyalty_cards?restaurant_id=eq.${encodeQueryValue(cardRestaurantId)}&visitor_token=eq.${encodeQueryValue(customerId)}&select=id&limit=1`);
    if (existing?.length) return { statusCode: 200, body: JSON.stringify({ registered: true, already_registered: true }) };

    await new CustomerCardRepository({ repository: this.repository }).ensure(url, key, cardRestaurantId, customerId);
    return { statusCode: 201, body: JSON.stringify({ registered: true, already_registered: false }) };
  } catch (error) {
    console.error('customer-join-restaurant error:', error.code || error.message);
    return { statusCode: 500, body: JSON.stringify({ error: 'Məkana qeydiyyatı tamamlamaq mümkün olmadı.' }) };
  }

  }
}

const service = new CustomerJoinRestaurantService();
exports.handler = secureHandler('customer-join-restaurant', {
  methods: ['POST'],
  limit: 20,
  windowSeconds: 60,
  maxBodyBytes: 2048
}, event => service.execute(event));

exports.Service = CustomerJoinRestaurantService;
