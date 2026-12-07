const { SupabaseRepository } = require('../repositories/supabase-repository');
const { secureHandler } = require('../lib/security');
const { getVapidConfig } = require('../lib/push');

class PushConfigService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
  const config = getVapidConfig();
  if (!config) {
    return {
      statusCode: 503,
      headers: { 'Cache-Control': 'no-store' },
      body: JSON.stringify({ error: 'Bildiriş xidməti Netlify mühitində qurulmayıb.', code: 'PUSH_NOT_CONFIGURED' })
    };
  }
  return {
    statusCode: 200,
    headers: { 'Cache-Control': 'no-store' },
    body: JSON.stringify({ publicKey: config.publicKey })
  };

  }
}

const service = new PushConfigService();
exports.handler = secureHandler('push-config', {
  methods: ['GET'],
  limit: 60,
  windowSeconds: 60,
  maxBodyBytes: 1024,
  preserveServerErrorResponse: true
}, event => service.execute(event));

exports.Service = PushConfigService;
