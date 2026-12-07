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
      `campaign_logs?restaurant_id=eq.${encodeURIComponent(restaurant.id)}&customer_id=eq.${encodeURIComponent(customerId)}&offer_code=eq.${encodeURIComponent(offerCode)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=offer_name,offer_type,expires_at&order=expires_at.desc&limit=1`);
    if (!matches?.length) return { statusCode: 404, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ valid: false, error: 'Bu müştəri üçün aktiv kampaniya kodu tapılmadı.' }) };
    return { statusCode: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify({ valid: true, offer_name: matches[0].offer_name, expires_at: matches[0].expires_at }) };
  } catch (error) {
    return { statusCode: ['42703', '42P01', 'PGRST204'].includes(error.code) ? 503 : 500, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: getSupabaseErrorMessage(error), code: error.code || 'SERVER_ERROR' }) };
  }

  }
}

const service = new VerifyCampaignCodeService();
exports.handler = secureHandler('verify-campaign-code', { limit: 30, preserveServerErrorResponse: true }, event => service.execute(event));

exports.Service = VerifyCampaignCodeService;
