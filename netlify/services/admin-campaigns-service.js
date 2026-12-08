const { SupabaseRepository } = require('../repositories/supabase-repository');
const { constantTimeEqual, isBoundedString, isValidRestaurantSlug, parseJsonObject } = require('../lib/request');
const { getSupabaseConfig, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');

const JSON_HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };

async function loadAll(url, key, resource, query, pageSize = 500, fetcher = sbFetch) {
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await fetcher(url, key, `${resource}?${query}&limit=${pageSize}&offset=${offset}`);
    rows.push(...(page || []));
    if (!page || page.length < pageSize) return rows;
  }
}

function firstValue(row, keys) {
  for (const key of keys) if (row[key] != null && row[key] !== '') return row[key];
  return null;
}

function groupCampaigns(rows, restaurantNames = new Map()) {
  const groups = new Map();
  for (const row of rows) {
    const code = String(firstValue(row, ['offer_code', 'campaign_code']) || '').trim();
    let expiresAt = firstValue(row, ['expires_at', 'ends_at', 'valid_until']);
    const name = String(firstValue(row, ['offer_name', 'campaign_name']) || '').trim();
    const type = String(firstValue(row, ['offer_type']) || '').trim();
    const message = String(firstValue(row, ['message', 'message_text', 'message_body', 'body', 'text']) || '').trim();
    const campaignId = firstValue(row, ['campaign_id']);
    const createdAt = firstValue(row, ['created_at']);
    if (!expiresAt && createdAt) {
      const hours = Number(message.match(/(?:etibarlıdır|valid for)\s*:?\s*(\d+)\s*(?:saat|hours?)/i)?.[1]);
      if (Number.isInteger(hours) && hours > 0 && hours <= 720) expiresAt = new Date(Date.parse(createdAt) + hours * 3600000).toISOString();
    }
    const key = campaignId
      ? `id:${campaignId}`
      : [code, expiresAt || '', name, type, message].join('|') || String(row.id || createdAt || groups.size);
    if (!groups.has(key)) {
      const messageCode = message.match(/(?:kampaniya|campaign)\s+(?:kodu|code)\s*:\s*(\d{4})/i)?.[1];
      groups.set(key, {
        id: String(campaignId || row.id || key),
        restaurant_id: row.restaurant_id || null,
        restaurant_name: restaurantNames.get(String(row.restaurant_id || '')) || '',
        campaign_id: campaignId ? String(campaignId) : '',
        log_ids: [],
        code: code || messageCode || '',
        name: name || type || 'Kampaniya',
        type,
        message,
        created_at: createdAt,
        expires_at: expiresAt,
        recipient_count: 0
      });
    }
    const campaign = groups.get(key);
    campaign.recipient_count += 1;
    if (row.id) campaign.log_ids.push(String(row.id));
    if (createdAt && (!campaign.created_at || Date.parse(createdAt) < Date.parse(campaign.created_at))) campaign.created_at = createdAt;
    if (expiresAt && (!campaign.expires_at || Date.parse(expiresAt) < Date.parse(campaign.expires_at))) campaign.expires_at = expiresAt;
  }
  return [...groups.values()].sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));
}

async function deleteCampaign(url, key, restaurantId, campaign, fetcher = sbFetch) {
  const restaurantFilter = `restaurant_id=eq.${encodeURIComponent(restaurantId)}`;
  if (campaign.campaign_id) {
    await fetcher(url, key, `campaign_logs?${restaurantFilter}&campaign_id=eq.${encodeURIComponent(campaign.campaign_id)}`, { method: 'DELETE' });
    try {
      await fetcher(url, key, `bonus_boosts?${restaurantFilter}&campaign_id=eq.${encodeURIComponent(campaign.campaign_id)}`, { method: 'DELETE' });
    } catch (error) {
      if (!['42P01', '42703', 'PGRST204', 'PGRST205'].includes(error.code)) throw error;
    }
    return;
  }
  const ids = [...new Set((campaign.log_ids || []).filter(id => /^[0-9a-f-]{36}$/i.test(id)))];
  if (!ids.length) throw new Error('Kampaniyanın qeydləri tapılmadı.');
  await fetcher(url, key, `campaign_logs?${restaurantFilter}&id=in.(${ids.map(encodeURIComponent).join(',')})`, { method: 'DELETE' });
}

class AdminCampaignsService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Yalnız POST sorğularına icazə verilir.' }) };
  try {
    const body = parseJsonObject(event.body);
    const slug = typeof body?.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    const accessCode = typeof body?.accessCode === 'string' ? body.accessCode.trim() : '';
    if (!isValidRestaurantSlug(slug) || !accessCode || !isBoundedString(accessCode, 256)) {
      return { statusCode: 400, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Restoran və admin kodu tələb olunur.' }) };
    }
    const { url, key } = getSupabaseConfig();
    const restaurants = await sbFetch(url, key, `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=id,name,parent_restaurant_id,admin_code&limit=1`);
    const restaurant = restaurants?.[0];
    if (!restaurant || !constantTimeEqual(String(restaurant.admin_code || '').trim(), accessCode)) {
      return { statusCode: 401, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Admin kodu yanlışdır.' }) };
    }
    const branches = restaurant.parent_restaurant_id
      ? []
      : await sbFetch(url, key, `restaurants?parent_restaurant_id=eq.${encodeURIComponent(restaurant.id)}&select=id,name`);
    const allowedRestaurants = restaurant.parent_restaurant_id ? [restaurant] : [restaurant, ...(branches || [])];
    const allowedRestaurantIds = allowedRestaurants.map(item => item.id);
    const rows = await loadAll(url, key, 'campaign_logs', `restaurant_id=in.(${allowedRestaurantIds.map(encodeURIComponent).join(',')})&select=*&order=created_at.desc`, 500, sbFetch);
    const campaigns = groupCampaigns(rows, new Map(allowedRestaurants.map(item => [String(item.id), item.name || 'Restoran'])));
    if (body.action === 'delete') {
      const requestedId = typeof body.campaignId === 'string' ? body.campaignId.trim() : '';
      const campaign = campaigns.find(item => item.id === requestedId || item.campaign_id === requestedId);
      if (!campaign) return { statusCode: 404, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Kampaniya tapılmadı.' }) };
      await deleteCampaign(url, key, campaign.restaurant_id || restaurant.id, campaign, sbFetch);
      return { statusCode: 200, headers: JSON_HEADERS, body: JSON.stringify({ deleted: true }) };
    }
    if (body.action && body.action !== 'list') return { statusCode: 400, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Əməliyyat tanınmadı.' }) };
    const now = Date.now();
    const expired = campaigns.filter(campaign => {
      const expiry = Date.parse(campaign.expires_at || '');
      return Number.isFinite(expiry) && expiry <= now;
    });
    for (const campaign of expired) await deleteCampaign(url, key, campaign.restaurant_id || restaurant.id, campaign, sbFetch);
    return { statusCode: 200, headers: JSON_HEADERS, body: JSON.stringify({ campaigns: campaigns.filter(campaign => !expired.includes(campaign)) }) };
  } catch (error) {
    console.error('admin-campaigns error:', { code: error.code || null, message: error.message || null });
    const schemaMissing = ['42703', '42P01', 'PGRST204', 'PGRST205'].includes(error.code);
    return { statusCode: schemaMissing ? 503 : 500, headers: JSON_HEADERS, body: JSON.stringify({ error: schemaMissing ? 'Kampaniya siyahısı üçün verilənlər bazası sxemini yeniləyin.' : 'Kampaniyaları yükləmək alınmadı.', code: error.code || 'SERVER_ERROR' }) };
  }

  }
}

const service = new AdminCampaignsService();
exports.handler = secureHandler('admin-campaigns', { limit: 30, preserveServerErrorResponse: true }, event => service.execute(event));

exports.Service = AdminCampaignsService;
