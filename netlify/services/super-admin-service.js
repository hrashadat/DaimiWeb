const { SupabaseRepository } = require('../repositories/supabase-repository');
const { randomBytes } = require('crypto');
const { getSupabaseConfig, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');
const { parseJsonObject, isValidRestaurantSlug, constantTimeEqual, isWeakPin } = require('../lib/request');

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
      const rows = await sbFetch(url, key, 'restaurants?select=id,slug,name,is_active,is_paid,payment_status,created_at&order=name.asc');
      return response(200, { restaurants: (rows || []).map(safe) });
    }
    if (body.action === 'create') {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
      const adminCode = typeof body.admin_code === 'string' ? body.admin_code.trim() : '';
      const address = typeof body.address === 'string' ? body.address.trim() : '';
      const rewardText = typeof body.reward_text === 'string' ? body.reward_text.trim() : '1 Kofe';
      const bonusMode = typeof body.bonus_mode === 'string' ? body.bonus_mode.trim().toLowerCase() : 'percent';
      const bonusModeText = typeof body.bonus_mode_text === 'string' ? body.bonus_mode_text.trim() : '';
      const bonusValueRaw = body.bonus_value;
      const bonusValue = Number(bonusValueRaw);
      const parseCoordinate = value => value === null || value === undefined || (typeof value === 'string' && value.trim() === '') ? null : Number(value);
      const lat = parseCoordinate(body.lat);
      const lng = parseCoordinate(body.lng);
      const invalidLat = lat !== null && (!Number.isFinite(lat) || lat < -90 || lat > 90);
      const invalidLng = lng !== null && (!Number.isFinite(lng) || lng < -180 || lng > 180);
      const invalidBonusMode = !['fixed', 'percent', 'text'].includes(bonusMode);
      const invalidBonusValue = bonusMode === 'text'
        ? !bonusModeText || Array.from(bonusModeText).length > 120
        : bonusValueRaw === undefined || bonusValueRaw === null || (typeof bonusValueRaw === 'string' && !bonusValueRaw.trim()) || !Number.isFinite(bonusValue) || bonusValue < 0 || Math.round(bonusValue * 100) !== bonusValue * 100 || (bonusMode === 'percent' && bonusValue > 100) || (bonusMode === 'fixed' && bonusValue > 99999999.99);
      if (name.length < 2 || name.length > 200 || !isValidRestaurantSlug(slug) || adminCode.length < 4 || adminCode.length > 256 || address.length > 500 || invalidLat || invalidLng || Array.from(rewardText).length > 80) {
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
    if (body.action === 'payment') {
      if (typeof body.id !== 'string' || !['active', 'inactive', 'suspended'].includes(body.payment_status)) return response(400, { error: 'Restoran və ödəniş statusu düzgün göstərilməyib.' });
      const rows = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(body.id)}&select=id,slug,name,is_active,is_paid,payment_status,created_at`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ is_active: body.payment_status === 'active', is_paid: body.payment_status === 'active', payment_status: body.payment_status }) });
      return rows?.[0] ? response(200, { restaurant: safe(rows[0]) }) : response(404, { error: 'Restoran tapılmadı.' });
    }
    if (body.action === 'delete') {
      if (typeof body.id !== 'string') return response(400, { error: 'Restoran ID-si yanlışdır.' });
      await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(body.id)}`, { method: 'DELETE' });
      return response(200, { ok: true });
    }
    return response(400, { error: 'Əməliyyat tanınmadı.' });
  } catch (error) {
    console.error('super-admin error:', { code: error.code || null, message: error.message || null, details: error.details || null, hint: error.hint || null });
    const missing = ['42703', 'PGRST204'].includes(error.code);
    const bonusModeConstraint = error.code === '23514' && /restaurants_bonus_mode_check/i.test(error.message || '');
    const notNullColumn = error.code === '23502' ? String(error.message || '').match(/column\s+"?([\w]+)"?/i)?.[1] : null;
    const message = bonusModeConstraint
      ? 'Restoran bazasının bonus rejimi məhdudiyyəti köhnədir. Supabase migration-ını tətbiq etdikdən sonra yenidən cəhd edin.'
      : missing
      ? 'Restoran cədvəlinin sxemi köhnədir. Lazım olan Supabase migration-ını tətbiq edin.'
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
