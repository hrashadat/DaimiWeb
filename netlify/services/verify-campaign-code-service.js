const { SupabaseRepository } = require('../repositories/supabase-repository');
const { constantTimeEqual, isBoundedString, isValidRestaurantSlug, isValidUuid, parseJsonObject } = require('../lib/request');
const { getSupabaseConfig, getSupabaseErrorMessage, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');

class VerifyCampaignCodeService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Yalnız POST sorğularına icazə verilir.' }) };
  try {
    const body = parseJsonObject(event.body);
    const slug = typeof body?.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    const accessCode = typeof body?.accessCode === 'string' ? body.accessCode.trim() : '';
    const offerCode = typeof body?.offer_code === 'string' ? body.offer_code.trim() : '';
    const customerId = typeof body?.customer_id === 'string' ? body.customer_id.trim() : '';
    if (!isValidRestaurantSlug(slug) || !accessCode || !isBoundedString(accessCode, 256) || !/^\d{4}$/.test(offerCode) || !isValidUuid(customerId)) {
      return { statusCode: 400, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: '4 rəqəmli kampaniya kodu və müştəri tələb olunur.' }) };
    }
    const { url, key } = getSupabaseConfig();
    const restaurants = await sbFetch(url, key, `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=id,admin_code&limit=1`);
    const restaurant = restaurants?.[0];
    if (!restaurant || !constantTimeEqual(String(restaurant.admin_code || '').trim(), accessCode)) {
      return { statusCode: 401, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Admin kodu yanlışdır.' }) };
    }
    const matches = await sbFetch(url, key,
      `campaign_logs?restaurant_id=eq.${encodeURIComponent(restaurant.id)}&customer_id=eq.${encodeURIComponent(customerId)}&offer_code=eq.${encodeURIComponent(offerCode)}&select=offer_name,offer_type,message,created_at,expires_at,status&order=expires_at.desc&limit=10`);
    const jsonHeaders = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    if (!matches?.length) {
      return { statusCode: 404, headers: jsonHeaders, body: JSON.stringify({ valid: false, code: 'INVALID_CAMPAIGN_CODE', error: 'Kampaniya kodu yanlışdır.' }) };
    }
    const now = Date.now();
    const expiryTime = row => {
      const storedExpiry = Date.parse(row.expires_at || '');
      if (Number.isFinite(storedExpiry)) return storedExpiry;
      const hours = Number(String(row.message || '').match(/(?:etibarlıdır|valid for)\s*:?\s*(\d+)\s*(?:saat|hours?)/i)?.[1]);
      const createdAt = Date.parse(row.created_at || '');
      return Number.isInteger(hours) && hours > 0 && hours <= 720 && Number.isFinite(createdAt)
        ? createdAt + hours * 3600000
        : null;
    };
    const activeStatuses = new Set(['prepared', 'active', 'sent']);
    const active = matches.find(row => activeStatuses.has(String(row.status || '').toLowerCase()) && (expiryTime(row) === null || expiryTime(row) > now));
    const expired = matches.find(row => expiryTime(row) !== null && expiryTime(row) <= now);
    if (!active && expired) {
      return { statusCode: 410, headers: jsonHeaders, body: JSON.stringify({ valid: false, code: 'CAMPAIGN_EXPIRED', error: 'Kampaniya kodunun vaxtı bitib.' }) };
    }
    if (!active) {
      return { statusCode: 409, headers: jsonHeaders, body: JSON.stringify({ valid: false, code: 'CAMPAIGN_INACTIVE', error: 'Kampaniya artıq aktiv deyil.' }) };
    }
    return { statusCode: 200, headers: jsonHeaders, body: JSON.stringify({ valid: true, offer_name: active.offer_name, offer_type: active.offer_type, message: active.message, expires_at: active.expires_at }) };
  } catch (error) {
    return { statusCode: ['42703', '42P01', 'PGRST204'].includes(error.code) ? 503 : 500, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: getSupabaseErrorMessage(error), code: error.code || 'SERVER_ERROR' }) };
  }

  }
}

const service = new VerifyCampaignCodeService();
exports.handler = secureHandler('verify-campaign-code', { limit: 30, preserveServerErrorResponse: true }, event => service.execute(event));

exports.Service = VerifyCampaignCodeService;
