const { SupabaseRepository } = require('../repositories/supabase-repository');
const { getSupabaseConfig, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');

class PublicRestaurantsService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
  if (event.httpMethod !== 'GET') return { statusCode: 405, body: '' };
  try {
    const { url, key } = getSupabaseConfig();
    const rows = await sbFetch(url, key, 'restaurants?is_active=eq.true&is_paid=eq.true&payment_status=eq.active&select=id,slug,name,about,address,lat,lng,phone,instagram,stamp_goal,bonus_mode,bonus_fixed_amount,bonus_percent,reward_text,bonus_mode_text&order=name.asc');
    return { statusCode: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ restaurants: rows || [] }) };
  } catch (error) {
    console.error('public-restaurants error:', error.code || error.message);
    return { statusCode: 500, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Restoran siyahısını yükləmək mümkün olmadı.' }) };
  }

  }
}

const service = new PublicRestaurantsService();
exports.handler = secureHandler('public-restaurants', { methods: ['GET'], limit: 60, windowSeconds: 60 }, event => service.execute(event));

exports.Service = PublicRestaurantsService;
