const { SupabaseRepository } = require('../repositories/supabase-repository');
const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8'
};
const { constantTimeEqual, isBoundedString, isValidRestaurantSlug, parseJsonObject } = require('../lib/request');
const { secureHandler } = require('../lib/security');
const { getSupabaseConfig, getSupabaseErrorMessage, sbFetch } = require('../lib/supabase');

class AdminLoginService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: JSON_HEADERS, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: JSON_HEADERS,
      body: JSON.stringify({ error: 'Yalnız POST sorğularına icazə verilir.' })
    };
  }

  try {
    const body = parseJsonObject(event.body);
    if (!body) {
      return {
        statusCode: 400,
        headers: JSON_HEADERS,
        body: JSON.stringify({ error: 'Sorğu məlumatı etibarsızdır.' })
      };
    }
    const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    const accessCodeValue = body.accessCode ?? body.adminCode ?? body.admin_code;
    const accessCode = typeof accessCodeValue === 'string' ? accessCodeValue.trim() : '';

    if (!isValidRestaurantSlug(slug) || !accessCode || !isBoundedString(accessCode, 256)) {
      return {
        statusCode: 400,
        headers: JSON_HEADERS,
        body: JSON.stringify({ error: 'Restoran kodu, admin kodu və personel PİN kodu tələb olunur.' })
      };
    }

    const { url, key } = getSupabaseConfig();
    let rows;
    let campaignDefaultsAvailable = true;
    let stampThemeAvailable = true;
    try {
      rows = await sbFetch(
        url,
        key,
        `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=id,slug,name,pin_code,admin_code,stamp_goal,stamp_card_theme,reward_text,bonus_mode_text,bonus_description,about,address,phone,instagram,menu_json,bonus_mode,bonus_fixed_amount,bonus_percent,campaign_default_hours,campaign_default_message`
      );
    } catch (error) {
      if (error.code !== '42703' && error.code !== 'PGRST204') throw error;
      stampThemeAvailable = false;
      try {
        rows = await sbFetch(
          url,
          key,
          `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=id,slug,name,pin_code,admin_code,stamp_goal,reward_text,about,address,phone,instagram,menu_json,bonus_mode,bonus_fixed_amount,bonus_percent,campaign_default_hours,campaign_default_message`
        );
      } catch (legacyError) {
        if (!['42703', 'PGRST204'].includes(legacyError.code)) throw legacyError;
        campaignDefaultsAvailable = false;
        rows = await sbFetch(
          url,
          key,
          `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=id,slug,name,pin_code,admin_code,stamp_goal,reward_text,about,address,phone,instagram,menu_json,bonus_mode,bonus_fixed_amount,bonus_percent`
        );
      }
    }

    const restaurant = rows?.[0];
    if (!restaurant) {
      return {
        statusCode: 404,
        headers: JSON_HEADERS,
        body: JSON.stringify({ error: 'Restoran tapılmadı.' })
      };
    }

    if (!String(restaurant.admin_code || '').trim()) {
      return {
        statusCode: 403,
        headers: JSON_HEADERS,
        body: JSON.stringify({ error: 'Bu restoran üçün admin giriş kodu təyin edilməyib.', code: 'ADMIN_CODE_NOT_CONFIGURED' })
      };
    }

    if (!constantTimeEqual(String(restaurant.admin_code || '').trim(), accessCode)) {
      return {
        statusCode: 401,
        headers: JSON_HEADERS,
        body: JSON.stringify({ error: 'Admin giriş kodu yanlışdır.' })
      };
    }

    const { admin_code, pin_code, ...safeRestaurant } = restaurant;
    if (!campaignDefaultsAvailable) {
      safeRestaurant.campaign_default_hours = 1;
      safeRestaurant.campaign_default_message = 'Sizə xüsusi fürsət!';
    }
    if (!stampThemeAvailable) safeRestaurant.stamp_card_theme = 'amber';
    let branches = [];
    try {
      const relations = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(restaurant.id)}&select=parent_restaurant_id&limit=1`);
      const parentId = relations?.[0]?.parent_restaurant_id || null;
      safeRestaurant.parent_restaurant_id = parentId;
      const ownerId = parentId || restaurant.id;
      branches = await sbFetch(url, key, `restaurants?parent_restaurant_id=eq.${encodeURIComponent(ownerId)}&select=id,slug,name,is_active,parent_restaurant_id&order=name.asc`);
      if (parentId) {
        branches = (branches || []).filter(branch => branch.id === restaurant.id);
        let owners;
        try {
          owners = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(parentId)}&select=id,name,stamp_goal,stamp_card_theme,reward_text,bonus_mode_text,bonus_description,bonus_mode,bonus_fixed_amount,bonus_percent&limit=1`);
        } catch (optionalSettingsError) {
          if (!['42703', 'PGRST204'].includes(optionalSettingsError.code)) throw optionalSettingsError;
          owners = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(parentId)}&select=id,name,stamp_goal,bonus_mode,bonus_fixed_amount,bonus_percent&limit=1`);
        }
        const owner = owners?.[0];
        if (!owner) throw new Error('Əsas restoran tapılmadı.');
        for (const field of ['stamp_goal', 'stamp_card_theme', 'reward_text', 'bonus_mode_text', 'bonus_description', 'bonus_mode', 'bonus_fixed_amount', 'bonus_percent']) {
          if (owner[field] !== undefined) safeRestaurant[field] = owner[field];
        }
        safeRestaurant.parent_restaurant_name = owner.name;
      }
    } catch (branchError) {
      if (!['42703', 'PGRST204'].includes(branchError.code)) throw branchError;
      branches = [];
      safeRestaurant.parent_restaurant_id = null;
    }
    const warnings = [];
    if (!campaignDefaultsAvailable) warnings.push('Kampaniya standartları üçün 20261128200000_customer_phones_campaigns.sql migration-ını Supabase-də tətbiq edin.');
    if (!stampThemeAvailable) warnings.push('Kart dizaynı üçün 20261201110000_card_design_and_qr_color.sql migration-ını Supabase-də tətbiq edin.');
    return {
      statusCode: 200,
      headers: JSON_HEADERS,
      body: JSON.stringify({ ok: true, restaurant: safeRestaurant, branches: branches || [], warning: warnings.join(' ') || null })
    };
  } catch (err) {
    console.error('admin-login error:', err);
    return {
      statusCode: ['42703', '42P01', 'PGRST204'].includes(err.code) ? 503 : 500,
      headers: JSON_HEADERS,
      body: JSON.stringify({ error: getSupabaseErrorMessage(err), code: err.code || 'SERVER_ERROR' })
    };
  }

  }
}

const service = new AdminLoginService();
exports.handler = event => service.execute(event);

exports.handler = secureHandler('admin-login', {
  limit: 100,
  windowSeconds: 300,
  rateLimitScope: event => {
    try {
      const body = JSON.parse(event.body || '{}');
      return typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    } catch {
      return '';
    }
  },
  preserveServerErrorResponse: true
}, exports.handler);

exports.Service = AdminLoginService;
