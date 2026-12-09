class SupabaseConfiguration {
  static cleanEnvValue(value) {
    let result = String(value || '').trim();
    if (result.length >= 2 &&
      ((result.startsWith('"') && result.endsWith('"')) ||
        (result.startsWith("'") && result.endsWith("'")))) {
      result = result.slice(1, -1).trim();
    }
    return result;
  }

  static getConfig() {
    const rawUrl = this.cleanEnvValue(process.env.SUPABASE_URL);
    const markdownMatch = rawUrl.match(/\((https?:\/\/[^)]+)\)/);
    const url = (markdownMatch ? markdownMatch[1] : rawUrl).replace(/^\[|\]$/g, '').replace(/\/+$/, '');
    const key = this.cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);
    if (!url || !key) throw new Error('SUPABASE_URL və ya SUPABASE_SERVICE_ROLE_KEY təyin edilməyib.');
    const keyParts = key.split('.');
    if (keyParts.length === 3) {
      let payload;
      try {
        payload = JSON.parse(Buffer.from(keyParts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
      } catch { throw new Error('SUPABASE_SERVICE_ROLE_KEY JWT formatı etibarsızdır.'); }
      if (payload?.role && payload.role !== 'service_role') throw new Error('SUPABASE_SERVICE_ROLE_KEY service_role icazəli açar olmalıdır.');
    }
    let parsedUrl;
    try { parsedUrl = new URL(url); } catch { throw new Error('SUPABASE_URL düzgün URL formatında deyil.'); }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') throw new Error('SUPABASE_URL http və ya https ünvanı olmalıdır.');
    return { url, key };
  }
}

class SupabaseHttpClient {
  static async fetch(url, key, path, options = {}) {
    const res = await fetch(`${url}/rest/v1/${path}`, {
      ...options,
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(options.headers || {}) }
    });
    const text = await res.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = { message: text }; }
    }
    if (!res.ok) {
      const error = new Error((data && (data.message || data.error)) || `Supabase xətası (${res.status})`);
      error.status = res.status;
      error.code = data && data.code;
      error.details = data && data.details;
      error.hint = data && data.hint;
      throw error;
    }
    return data;
  }
}

class SupabaseErrorMapper {
  static message(error) {
    if (['42703', 'PGRST204'].includes(error?.code)) {
      const detail = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`.toLowerCase();
      if (detail.includes('offer_code')) return 'Kampaniya kodu sütunu Supabase sxemində yoxdur. 20261203120000_campaign_offer_code.sql migration-ını tətbiq edin.';
      if (detail.includes('offer_name') || detail.includes('offer_type')) return 'Kampaniya təklif sahələri Supabase sxemində yoxdur. 20261128220000_campaign_offer_details.sql migration-ını tətbiq edin.';
      if (detail.includes('campaign_logs') || detail.includes('bonus_boosts') || detail.includes('campaign_default_hours')) return 'Kampaniya cədvəlləri Supabase sxemində yoxdur. 20261128200000_customer_phones_campaigns.sql və sonrakı kampaniya migration-larını tətbiq edin.';
      if (detail.includes('phone')) return 'Müştəri telefon sahələrinin migration-ı Supabase-də tətbiq olunmayıb. 20261128200000_customer_phones_campaigns.sql migration-ını tətbiq edin.';
      return 'Supabase sxemində tələb olunan kampaniya sütunu yoxdur. Müvafiq campaign migration-ını tətbiq edib sxem keşini yeniləyin.';
    }
    if (['42P01', 'PGRST205'].includes(error?.code)) return 'Supabase-də kampaniya cədvəli yoxdur. 20261128200000_customer_phones_campaigns.sql və sonrakı kampaniya migration-larını tətbiq edin.';
    if (error?.code === '42501') return 'Supabase cədvəl icazəsi yoxdur. service_role GRANT migration-ını Supabase SQL Editor-də tətbiq edin.';
    return `Server xətası: ${error?.message || 'Naməlum xəta.'}`;
  }
}

const getSupabaseConfig = () => SupabaseConfiguration.getConfig();
const sbFetch = (...args) => SupabaseHttpClient.fetch(...args);
const getSupabaseErrorMessage = error => SupabaseErrorMapper.message(error);

module.exports = { SupabaseConfiguration, SupabaseHttpClient, SupabaseErrorMapper, getSupabaseConfig, getSupabaseErrorMessage, sbFetch };
