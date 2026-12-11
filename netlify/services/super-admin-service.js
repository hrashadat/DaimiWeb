const { SupabaseRepository } = require('../repositories/supabase-repository');
const { randomBytes } = require('crypto');
const { getSupabaseConfig, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');
const { parseJsonObject, isValidRestaurantSlug, isValidUuid, constantTimeEqual, isWeakPin } = require('../lib/request');
const localizedBonusText = require('../../bonus-text');

const response = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
const safe = row => { const { admin_code, pin_code, ...visible } = row; return visible; };

class SuperAdminService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
  const body = parseJsonObject(event.body);
  const expected = String(process.env.SUPER_ADMIN_CODE || '');
  if (!body || !expected || typeof body.code !== 'string' || !constantTimeEqual(body.code, expected)) {
    return response(expected ? 401 : 503, { error: expected ? 'Super Admin kodu yanlışdır.' : 'SUPER_ADMIN_CODE Netlify mühitində qurulmayıb.', code: expected ? 'UNAUTHORIZED' : 'SUPER_ADMIN_NOT_CONFIGURED' });
  }
  const { url, key } = getSupabaseConfig();
  try {
    if (body.action === 'list') {
      const rows = await sbFetch(url, key, 'restaurants?select=id,slug,name,parent_restaurant_id,is_active,is_paid,payment_status,created_at&order=name.asc');
      return response(200, { restaurants: (rows || []).map(safe) });
    }
    if (body.action === 'settings') {
      if (!isValidUuid(body.id)) return response(400, { error: 'Restoran ID-si yanlışdır.' });
      const fields = 'id,name,address,about,phone,instagram,stamp_goal,reward_text,bonus_description,bonus_mode,bonus_mode_text,bonus_fixed_amount,bonus_percent,stamp_card_theme,campaign_default_hours,campaign_default_message,parent_restaurant_id';
      const rows = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(body.id)}&select=${fields}&limit=1`);
      const restaurant = rows?.[0];
      if (!restaurant) return response(404, { error: 'Restoran tapılmadı.' });
      if (restaurant.parent_restaurant_id) {
        const parent = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(restaurant.parent_restaurant_id)}&select=stamp_goal,reward_text,bonus_description,bonus_mode,bonus_mode_text,bonus_fixed_amount,bonus_percent,stamp_card_theme&limit=1`);
        if (parent?.[0]) Object.assign(restaurant, parent[0]);
      }
      return response(200, { restaurant: safe(restaurant) });
    }
    if (body.action === 'create-branch') {
      const parentId = typeof body.parent_restaurant_id === 'string' ? body.parent_restaurant_id.trim() : '';
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
      const adminCode = typeof body.admin_code === 'string' ? body.admin_code.trim() : '';
      if (!parentId) return response(400, { error: 'Əsas restoran seçilməyib.' });
      if (name.length < 2 || name.length > 200) return response(400, { error: 'Filial adı 2–200 simvol arasında olmalıdır.' });
      if (!isValidRestaurantSlug(slug)) return response(400, { error: 'Slug yalnız kiçik a–z hərfləri, rəqəm və defisdən ibarət olmalıdır.' });
      if (adminCode.length < 4 || adminCode.length > 256) return response(400, { error: 'Filial admin kodu 4–256 simvol arasında olmalıdır.' });
      const parentFields = ['id', 'name', 'address', 'is_active', 'is_paid', 'payment_status', 'admin_code', 'pin_code', 'stamp_goal', 'bonus_mode', 'bonus_mode_text', 'bonus_fixed_amount', 'bonus_percent', 'reward_text', 'stamp_card_theme', 'bonus_description', 'about', 'phone', 'instagram', 'menu_json', 'campaign_default_hours', 'campaign_default_message'];
      let parents;
      for (let attempt = 0; attempt <= parentFields.length; attempt += 1) {
        try {
          parents = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(parentId)}&select=${parentFields.join(',')}&limit=1`);
          break;
        } catch (error) {
          if (!['42703', 'PGRST204'].includes(error.code)) throw error;
          const missingField = error.code === 'PGRST204'
            ? String(error.message || '').match(/Could not find the '([^']+)' column/i)?.[1]
            : String(error.message || '').match(/column\s+(?:[\w"]+\.)?"?([\w]+)"?/i)?.[1];
          if (!missingField || !parentFields.includes(missingField) || missingField === 'id') throw error;
          parentFields.splice(parentFields.indexOf(missingField), 1);
        }
      }
      const parent = parents?.[0];
      if (!parent) return response(404, { error: 'Əsas restoran tapılmadı.' });
      let pin;
      do { pin = String(randomBytes(2).readUInt16BE(0) % 9000 + 1000); } while (isWeakPin(pin));
      const data = {
        name, slug, address: parent.address || '', parent_restaurant_id: parent.id,
        is_active: Boolean(parent.is_active), is_paid: Boolean(parent.is_paid), payment_status: parent.payment_status || 'inactive',
        admin_code: adminCode, pin_code: pin, stamp_goal: parent.stamp_goal || 5,
        bonus_mode: parent.bonus_mode || 'fixed', bonus_fixed_amount: parent.bonus_fixed_amount || 0,
        bonus_percent: parent.bonus_percent || 0, reward_text: parent.reward_text || 'Bonus'
      };
      for (const field of ['about', 'phone', 'instagram', 'menu_json', 'campaign_default_hours', 'campaign_default_message', 'stamp_card_theme', 'bonus_description']) {
        if (!parentFields.includes(field)) continue;
        const fallback = field === 'menu_json' ? [] : field === 'campaign_default_hours' ? 1 : field === 'campaign_default_message' ? 'Sizə xüsusi fürsət!' : field === 'stamp_card_theme' ? 'solar-amber' : '';
        data[field] = parent[field] ?? fallback;
      }
      if (parent.bonus_mode === 'text') data.bonus_mode_text = parent.bonus_mode_text || 'Bonus';
      const rows = await sbFetch(url, key, 'restaurants?select=id,slug,name,parent_restaurant_id,is_active,is_paid,payment_status,created_at', {
        method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(data)
      });
      if (!rows?.[0]) throw new Error('Filial bazaya yazılmadı.');
      return response(201, { restaurant: safe(rows[0]), credentials: { admin_code: adminCode, pin_code: pin } });
    }
    if (body.action === 'create') {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
      const adminCode = typeof body.admin_code === 'string' ? body.admin_code.trim() : '';
      const address = typeof body.address === 'string' ? body.address.trim() : '';
      const rewardTextResult = localizedBonusText.validate(typeof body.reward_text === 'string' ? body.reward_text : '1 Kofe', 80);
      const rewardText = rewardTextResult.value;
      const bonusMode = typeof body.bonus_mode === 'string' ? body.bonus_mode.trim().toLowerCase() : 'percent';
      const bonusModeTextResult = localizedBonusText.validate(typeof body.bonus_mode_text === 'string' ? body.bonus_mode_text : '', 120, bonusMode === 'text');
      const bonusModeText = bonusModeTextResult.value;
      const bonusValueRaw = body.bonus_value;
      const bonusValue = Number(bonusValueRaw);
      const parseCoordinate = value => value === null || value === undefined || (typeof value === 'string' && value.trim() === '') ? null : Number(value);
      const lat = parseCoordinate(body.lat);
      const lng = parseCoordinate(body.lng);
      const invalidLat = lat !== null && (!Number.isFinite(lat) || lat < -90 || lat > 90);
      const invalidLng = lng !== null && (!Number.isFinite(lng) || lng < -180 || lng > 180);
      const invalidBonusMode = !['fixed', 'percent', 'text'].includes(bonusMode);
      const invalidBonusValue = bonusMode === 'text'
        ? !bonusModeTextResult.valid
        : bonusValueRaw === undefined || bonusValueRaw === null || (typeof bonusValueRaw === 'string' && !bonusValueRaw.trim()) || !Number.isFinite(bonusValue) || bonusValue < 0 || Math.round(bonusValue * 100) !== bonusValue * 100 || (bonusMode === 'percent' && bonusValue > 100) || (bonusMode === 'fixed' && bonusValue > 99999999.99);
      if (name.length < 2 || name.length > 200 || !isValidRestaurantSlug(slug) || adminCode.length < 4 || adminCode.length > 256 || address.length > 500 || invalidLat || invalidLng || !rewardTextResult.valid) {
        return response(400, { error: 'Restoran adı, slug və 4–256 simvolluq admin kodu tələb olunur. Ünvanı və koordinatları boş saxlaya və ya daxil etdikdə düzgün yaza bilərsiniz.' });
      }
      if (invalidBonusMode || invalidBonusValue) return response(400, { error: 'Bonus rejimini və uyğun bonus dəyərini düzgün daxil edin.' });
      let pin;
      do { pin = String(randomBytes(2).readUInt16BE(0) % 9000 + 1000); } while (isWeakPin(pin));
      const restaurantData = { name, slug, address, is_active: false, is_paid: false, payment_status: 'inactive', admin_code: adminCode, pin_code: pin, stamp_goal: 5, bonus_mode: bonusMode, bonus_fixed_amount: bonusMode === 'fixed' ? bonusValue : 10, bonus_percent: bonusMode === 'percent' ? bonusValue : 0, reward_text: rewardText || '1 Kofe' };
      if (bonusMode === 'text') restaurantData.bonus_mode_text = bonusModeText;
      if (lat !== null) restaurantData.lat = lat;
      if (lng !== null) restaurantData.lng = lng;
      let rows;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        try {
          rows = await sbFetch(url, key, 'restaurants?select=id,slug,name,is_active,is_paid,payment_status,created_at', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(restaurantData) });
          break;
        } catch (error) {
          if (error.code === '23514' && /restaurants_bonus_mode_check/i.test(error.message || '')) throw error;
          const missingColumn = error.code === 'PGRST204'
            ? error.message.match(/Could not find the '([^']+)' column/i)?.[1]
            : error.code === '42703'
              ? error.message.match(/column\s+"?([\w]+)"?/i)?.[1]
              : null;
          const optionalBlank = ['address', 'lat', 'lng'].includes(missingColumn)
            && (restaurantData[missingColumn] === '' || restaurantData[missingColumn] === null || restaurantData[missingColumn] === undefined);
          if (!optionalBlank) throw error;
          delete restaurantData[missingColumn];
        }
      }
      if (!rows?.[0]) throw new Error('Restoran bazaya yazılmadı.');
      return response(201, { restaurant: safe(rows?.[0] || {}), credentials: { admin_code: adminCode, pin_code: pin } });
    }
    if (body.action === 'credentials') {
      if (typeof body.id !== 'string') return response(400, { error: 'Restoran ID-si yanlışdır.' });
      const rows = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(body.id)}&select=id,name,slug,admin_code,pin_code&limit=1`);
      return rows?.[0] ? response(200, {
        restaurant: { id: rows[0].id, name: rows[0].name, slug: rows[0].slug },
        credentials: { admin_code: rows[0].admin_code || '', pin_code: rows[0].pin_code || '' }
      }) : response(404, { error: 'Restoran tapılmadı.' });
    }
    if (body.action === 'update-credentials') {
      if (typeof body.id !== 'string') return response(400, { error: 'Restoran ID-si yanlışdır.' });
      const patch = {};
      if (body.admin_code !== undefined) {
        if (typeof body.admin_code !== 'string' || body.admin_code.trim().length < 4 || body.admin_code.trim().length > 256) return response(400, { error: 'Admin kodu 4–256 simvol arasında olmalıdır.' });
        patch.admin_code = body.admin_code.trim();
      }
      if (body.pin_code !== undefined) {
        if (typeof body.pin_code !== 'string' || isWeakPin(body.pin_code.trim())) return response(400, { error: 'Kassir PİN kodu asan təxmin edilən olmayan 4 rəqəm olmalıdır.' });
        patch.pin_code = body.pin_code.trim();
      }
      if (!Object.keys(patch).length) return response(400, { error: 'Dəyişdiriləcək kod daxil edilməyib.' });
      const rows = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(body.id)}&select=id`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch) });
      return rows?.[0] ? response(200, { ok: true }) : response(404, { error: 'Restoran tapılmadı.' });
    }
    if (body.action === 'update-settings') {
      if (!isValidUuid(body.id)) return response(400, { error: 'Restoran ID-si yanlışdır.' });
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const address = typeof body.address === 'string' ? body.address.trim() : '';
      const about = typeof body.about === 'string' ? body.about.trim() : '';
      const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
      const instagram = typeof body.instagram === 'string' ? body.instagram.trim() : '';
      const rewardTextResult = localizedBonusText.validate(typeof body.reward_text === 'string' ? body.reward_text : '', 80);
      const rewardText = rewardTextResult.value;
      const bonusDescription = typeof body.bonus_description === 'string' ? body.bonus_description.trim() : '';
      const bonusModeTextResult = localizedBonusText.validate(typeof body.bonus_mode_text === 'string' ? body.bonus_mode_text : '', 120, String(body.bonus_mode || '').trim().toLowerCase() === 'text');
      const bonusModeText = bonusModeTextResult.value;
      const bonusMode = typeof body.bonus_mode === 'string' ? body.bonus_mode.trim().toLowerCase() : '';
      const stampCardTheme = typeof body.stamp_card_theme === 'string' ? body.stamp_card_theme.trim() : '';
      const campaignDefaultHours = Number(body.campaign_default_hours);
      const campaignDefaultMessage = typeof body.campaign_default_message === 'string' ? body.campaign_default_message.trim() : '';
      const stampGoal = Number(body.stamp_goal);
      const bonusValue = Number(body.bonus_value);
      const validThemes = ['amber', 'midnight', 'citrus', 'terracotta', 'forest', 'ocean', 'rose', 'plum', 'sunset-ember', 'midnight-carbon', 'emerald-matcha', 'royal-cobalt', 'berry-velvet', 'espresso-roast', 'ocean-teal', 'solar-amber', 'slate-minimal', 'neon-violet'];
      const bonusValueInvalid = bonusMode === 'text'
        ? !bonusModeTextResult.valid
        : !Number.isFinite(bonusValue) || bonusValue < 0 || Math.round(bonusValue * 100) !== bonusValue * 100 || (bonusMode === 'percent' && bonusValue > 100) || (bonusMode === 'fixed' && bonusValue > 99999999.99);
      if (name.length < 2 || name.length > 200 || address.length > 500 || about.length > 3000 || phone.length > 40 || instagram.length > 200 || !rewardTextResult.valid || bonusDescription.length > 1000 || !Number.isInteger(stampGoal) || stampGoal < 1 || stampGoal > 16 || !validThemes.includes(stampCardTheme) || !Number.isInteger(campaignDefaultHours) || campaignDefaultHours < 1 || campaignDefaultHours > 720 || campaignDefaultMessage.length > 2000) {
        return response(400, { error: 'Restoran məlumatlarını yoxlayın. Möhür hədəfi 1–16 arasında olmalıdır.' });
      }
      if (!['fixed', 'percent', 'text'].includes(bonusMode) || bonusValueInvalid) return response(400, { error: 'Bonus rejimini və dəyərini düzgün daxil edin.' });
      const current = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(body.id)}&select=id,parent_restaurant_id&limit=1`);
      if (!current?.[0]) return response(404, { error: 'Restoran tapılmadı.' });
      const detailsPatch = { name, address, about, phone, instagram };
      const loyaltyPatch = {
        stamp_goal: stampGoal,
        reward_text: rewardText || 'Bonus',
        bonus_description: bonusDescription,
        bonus_mode: bonusMode,
        bonus_mode_text: bonusMode === 'text' ? bonusModeText : '',
        bonus_fixed_amount: bonusMode === 'fixed' ? bonusValue : 10,
        bonus_percent: bonusMode === 'percent' ? bonusValue : 0,
        stamp_card_theme: stampCardTheme
      };
      detailsPatch.campaign_default_hours = campaignDefaultHours;
      detailsPatch.campaign_default_message = campaignDefaultMessage;
      const details = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(body.id)}&select=id`, {
        method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(current[0].parent_restaurant_id ? detailsPatch : { ...detailsPatch, ...loyaltyPatch })
      });
      if (!details?.[0]) return response(404, { error: 'Restoran tapılmadı.' });
      if (current[0].parent_restaurant_id) {
        const parent = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(current[0].parent_restaurant_id)}&select=id`, {
          method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(loyaltyPatch)
        });
        if (!parent?.[0]) return response(404, { error: 'Əsas restoran tapılmadı.' });
      }
      return response(200, { ok: true });
    }
    if (body.action === 'payment') {
      if (typeof body.id !== 'string' || !['active', 'inactive', 'suspended'].includes(body.payment_status)) return response(400, { error: 'Restoran və ödəniş statusu düzgün göstərilməyib.' });
      const rows = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(body.id)}&select=id,slug,name,is_active,is_paid,payment_status,created_at`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ is_active: body.payment_status === 'active', is_paid: body.payment_status === 'active', payment_status: body.payment_status }) });
      return rows?.[0] ? response(200, { restaurant: safe(rows[0]) }) : response(404, { error: 'Restoran tapılmadı.' });
    }
    if (body.action === 'clear-customer-data') {
      if (!isValidUuid(body.id)) return response(400, { error: 'Restoran ID-si yanlışdır.' });
      const rootRows = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(body.id)}&select=id&limit=1`);
      if (!rootRows?.[0]) return response(404, { error: 'Restoran tapılmadı.' });
      const restaurantIds = [body.id];
      let parentIds = [body.id];
      while (parentIds.length) {
        const parentFilter = `in.(${parentIds.map(value => encodeURIComponent(value)).join(',')})`;
        const branches = await sbFetch(url, key, `restaurants?parent_restaurant_id=${parentFilter}&select=id`);
        const descendants = (branches || []).map(branch => branch.id).filter(id => !restaurantIds.includes(id));
        restaurantIds.push(...descendants);
        parentIds = descendants;
      }
      const restaurantFilter = `in.(${restaurantIds.map(value => encodeURIComponent(value)).join(',')})`;
      const removeRows = async (table, filter) => {
        const removed = await sbFetch(url, key, `${table}?${filter}&select=id`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
        return Array.isArray(removed) ? removed.length : 0;
      };
      const counts = {};
      counts.transactions = await removeRows('card_transactions', `restaurant_id=${restaurantFilter}`);
      counts.cards = await removeRows('loyalty_cards', `restaurant_id=${restaurantFilter}`);
      counts.campaignLogs = await removeRows('campaign_logs', `restaurant_id=${restaurantFilter}`);
      counts.bonusBoosts = await removeRows('bonus_boosts', `restaurant_id=${restaurantFilter}`);
      counts.pushSubscriptions = await removeRows('push_subscriptions', `restaurant_id=${restaurantFilter}`);
      counts.customers = await removeRows('customers', `restaurant_id=${restaurantFilter}`);
      return response(200, { ok: true, restaurants: restaurantIds.length, deleted: counts });
    }
    if (body.action === 'delete') {
      if (!isValidUuid(body.id)) return response(400, { error: 'Restoran ID-si yanlışdır.' });
      await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(body.id)}`, { method: 'DELETE' });
      return response(200, { ok: true });
    }
    return response(400, { error: 'Əməliyyat tanınmadı.' });
  } catch (error) {
    console.error('super-admin error:', { code: error.code || null, message: error.message || null, details: error.details || null, hint: error.hint || null });
    const missing = ['42703', 'PGRST204'].includes(error.code);
    const missingColumn = error.code === 'PGRST204'
      ? String(error.message || '').match(/Could not find the '([^']+)' column/i)?.[1]
      : error.code === '42703'
        ? String(error.message || '').match(/column\s+(?:[\w"]+\.)?"?([\w]+)"?/i)?.[1]
        : null;
    const bonusModeConstraint = error.code === '23514' && /restaurants_bonus_mode_check/i.test(error.message || '');
    const notNullColumn = error.code === '23502' ? String(error.message || '').match(/column\s+"?([\w]+)"?/i)?.[1] : null;
    const missingColumnMigration = {
      parent_restaurant_id: '20261208130000_customer_global_accounts_and_restaurant_branches.sql',
      is_paid: '20261202100500_restaurant_payment_and_bonus_text.sql',
      payment_status: '20261202100500_restaurant_payment_and_bonus_text.sql',
      bonus_mode: '20261125173752_add_bonus_columns.sql',
      bonus_fixed_amount: '20261125173752_add_bonus_columns.sql',
      bonus_percent: '20261125173752_add_bonus_columns.sql',
      bonus_mode_text: '20261202120000_add_bonus_mode_text.sql'
    }[missingColumn];
    const message = bonusModeConstraint
      ? 'Restoran bazasının bonus rejimi məhdudiyyəti köhnədir. Supabase migration-ını tətbiq etdikdən sonra yenidən cəhd edin.'
      : missing
      ? missingColumnMigration
        ? `Supabase-də “${missingColumn}” sütunu yoxdur. Super Admin-i işlətmək üçün ${missingColumnMigration} migration-ını SQL Editor-də tətbiq edin.`
        : 'Restoran cədvəlinin sxemi köhnədir. Supabase migration-larını tətbiq edin.'
      : error.code === '23505'
        ? 'Bu slug artıq istifadə olunur.'
        : notNullColumn
          ? `Verilənlər bazasında “${notNullColumn}” sahəsi boş qala bilməz.`
          : error.message || 'Super Admin əməliyyatı uğursuz oldu.';
    return response(missing || bonusModeConstraint ? 503 : error.code === '23505' ? 409 : error.code === '23502' ? 400 : 500, { error: message, code: error.code || 'SERVER_ERROR' });
  }

  }
}

const service = new SuperAdminService();
exports.handler = secureHandler('super-admin', { limit: 20, windowSeconds: 60, maxBodyBytes: 8192, preserveServerErrorResponse: true }, event => service.execute(event));

exports.Service = SuperAdminService;
