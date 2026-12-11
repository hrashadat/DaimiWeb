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
    const fields = ['id', 'slug', 'name', 'about', 'address', 'lat', 'lng', 'phone', 'instagram', 'stamp_goal', 'bonus_mode', 'bonus_fixed_amount', 'bonus_percent', 'reward_text', 'bonus_mode_text'];
    let rows;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        rows = await sbFetch(url, key, `restaurants?is_active=eq.true&is_paid=eq.true&payment_status=eq.active&select=${fields.join(',')}&order=name.asc`);
        break;
      } catch (error) {
        const missingColumn = error.code === 'PGRST204'
          ? String(error.message || '').match(/Could not find the '([^']+)' column/i)?.[1]
          : error.code === '42703'
            ? String(error.message || '').match(/column\s+(?:[\w"]+\.)?"?([\w]+)"?/i)?.[1]
            : null;
        if (!['reward_text', 'bonus_mode_text'].includes(missingColumn) || !fields.includes(missingColumn)) throw error;
        fields.splice(fields.indexOf(missingColumn), 1);
      }
    }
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
