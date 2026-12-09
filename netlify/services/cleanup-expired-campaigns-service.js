const { SupabaseRepository } = require('../repositories/supabase-repository');
const { getSupabaseConfig, sbFetch } = require('../lib/supabase');

const PAGE_SIZE = 500;
const MAX_BATCHES = 4;
const missingBonusTable = error => ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(error.code);

class CleanupExpiredCampaignsService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
  const { url, key } = getSupabaseConfig();
  const now = new Date().toISOString();
  let archivedCampaigns = 0;

  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const expired = await sbFetch(url, key,
      `campaign_logs?expires_at=lt.${encodeURIComponent(now)}&status=neq.expired&select=id,restaurant_id,campaign_id&limit=${PAGE_SIZE}`);
    if (!expired?.length) break;

    const campaigns = new Map();
    const legacyRows = [];
    for (const row of expired) {
      if (row.campaign_id) {
        const groupKey = `${row.restaurant_id}:${row.campaign_id}`;
        if (!campaigns.has(groupKey)) campaigns.set(groupKey, { restaurantId: row.restaurant_id, campaignId: row.campaign_id });
      } else if (row.id && row.restaurant_id) {
        legacyRows.push(row);
      }
    }

    for (const campaign of campaigns.values()) {
      const restaurantFilter = `restaurant_id=eq.${encodeURIComponent(campaign.restaurantId)}`;
      await sbFetch(url, key, `campaign_logs?${restaurantFilter}&campaign_id=eq.${encodeURIComponent(campaign.campaignId)}`, {
        method: 'PATCH', body: JSON.stringify({ status: 'expired' })
      });
      try {
        await sbFetch(url, key, `bonus_boosts?${restaurantFilter}&campaign_id=eq.${encodeURIComponent(campaign.campaignId)}`, { method: 'DELETE' });
      } catch (error) {
        if (!missingBonusTable(error)) throw error;
      }
      archivedCampaigns += 1;
    }

    for (const row of legacyRows) {
      await sbFetch(url, key,
        `campaign_logs?restaurant_id=eq.${encodeURIComponent(row.restaurant_id)}&id=eq.${encodeURIComponent(row.id)}`, {
          method: 'PATCH', body: JSON.stringify({ status: 'expired' })
        });
      archivedCampaigns += 1;
    }
    if (expired.length < PAGE_SIZE) break;
  }

  // Expired boosts without a matching log are also stale and can be removed safely.
  try {
    for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
      const boosts = await sbFetch(url, key,
        `bonus_boosts?expires_at=lt.${encodeURIComponent(now)}&select=id&limit=${PAGE_SIZE}`);
      if (!boosts?.length) break;
      const ids = boosts.map(row => row.id).filter(Boolean);
      if (!ids.length) break;
      await sbFetch(url, key, `bonus_boosts?id=in.(${ids.map(encodeURIComponent).join(',')})`, { method: 'DELETE' });
      if (boosts.length < PAGE_SIZE) break;
    }
  } catch (error) {
    if (!missingBonusTable(error)) throw error;
  }

  console.info('Expired campaigns archived:', { archivedCampaigns });
  return { statusCode: 200, body: JSON.stringify({ archivedCampaigns }) };

  }
}

const service = new CleanupExpiredCampaignsService();
exports.handler = event => service.execute(event);

exports.Service = CleanupExpiredCampaignsService;
