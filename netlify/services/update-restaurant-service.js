const { SupabaseRepository } = require('../repositories/supabase-repository');
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const { constantTimeEqual, isBoundedString, isValidRestaurantSlug, parseJsonObject } = require('../lib/request');
const { secureHandler } = require('../lib/security');
const { getSupabaseConfig, getSupabaseErrorMessage, sbFetch } = require('../lib/supabase');
const localizedBonusText = require('../../bonus-text');

function fieldError(field, error) {
  return {
    statusCode: 400,
    headers: JSON_HEADERS,
    body: JSON.stringify({ error, field })
  };
}

function validateTextField(value, { minimum, maximum, optional = false }) {
  const text = value === undefined || value === null ? '' : value;
  if (typeof text !== 'string') return 'Mətn formatında daxil edin.';

  const length = Array.from(text.trim()).length;
  if (optional && length === 0) return null;
  if (length < minimum) return `Minimum ${minimum} simvol olmalıdır.`;
  if (length > maximum) return `Maksimum ${maximum} simvol ola bilər.`;
  return null;
}

class UpdateRestaurantService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Method Not Allowed' }) };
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
      return { statusCode: 400, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Slug, admin kodu və cari personel PİN kodu tələb olunur.' }) };
    }

    const stampGoalValue = typeof body.stamp_goal === 'number' || typeof body.stamp_goal === 'string'
      ? String(body.stamp_goal).trim()
      : '';
    const stampGoal = /^\d+$/.test(stampGoalValue) ? Number(stampGoalValue) : NaN;
    const cashierPin = typeof body.cashier_pin === 'string' ? body.cashier_pin.trim() : '';
    const bonusMode = typeof body.bonus_mode === 'string' ? body.bonus_mode.trim().toLowerCase() : '';
    const campaignHours = Number(body.campaign_default_hours ?? 1);
    const campaignMessage = typeof body.campaign_default_message === 'string' ? body.campaign_default_message.trim() : '';
    const stampCardTheme = typeof body.stamp_card_theme === 'string' ? body.stamp_card_theme.trim() : 'amber';

    if (!Number.isInteger(stampGoal) || stampGoal < 1 || stampGoal > 16) {
      return fieldError('stampGoalInput', 'Möhür sayı 1-16 arası tam ədəd olmalıdır.');
    }

    if (bonusMode !== 'fixed' && bonusMode !== 'percent' && bonusMode !== 'text') {
      return fieldError('bonusModeInput', 'Bonus rejimi düzgün seçilməyib.');
    }
    if (body.bonus_mode_text !== undefined && typeof body.bonus_mode_text !== 'string') {
      return fieldError('bonusModeTextInput', 'Bonus mətni düzgün formatda daxil edin.');
    }
    const bonusModeTextResult = localizedBonusText.validate(typeof body.bonus_mode_text === 'string' ? body.bonus_mode_text : '', 120, bonusMode === 'text');
    if (!bonusModeTextResult.valid) {
      return fieldError('bonusModeTextInput', 'Bonus mətnini 1-120 simvol arasında daxil edin.');
    }
    const bonusModeText = bonusModeTextResult.value;
    const rewardTextResult = localizedBonusText.validate(typeof body.reward_text === 'string' ? body.reward_text : 'BONUS', 80);
    if (!rewardTextResult.valid) return fieldError('rewardTextInput', 'Bonus banner mətni 80 simvoldan çox ola bilməz.');
    if (![
      'amber', 'midnight', 'citrus', 'terracotta', 'forest', 'ocean', 'rose', 'plum',
      'sunset-ember', 'midnight-carbon', 'emerald-matcha', 'royal-cobalt',
      'berry-velvet', 'espresso-roast', 'ocean-teal', 'solar-amber',
      'slate-minimal', 'neon-violet'
    ].includes(stampCardTheme)) {
      return fieldError('stampThemeField', 'Kart dizaynını siyahıdan seçin.');
    }
    if (!Number.isInteger(campaignHours) || campaignHours < 1 || campaignHours > 720 || campaignMessage.length > 2000) {
      return fieldError('campaignDefaultHoursInput', 'Kampaniya müddəti 1–720 saat olmalı, mətn 2000 simvoldan çox olmamalıdır.');
    }

    if (cashierPin && (!/^\d{4}$/.test(cashierPin) || /^(\d)\1{3}$/.test(cashierPin) || ['0123', '1234', '2345', '3456', '4567', '5678', '6789', '9876', '8765', '7654', '6543', '5432', '4321', '3210'].includes(cashierPin))) {
      return fieldError('cashierPinInput', 'Kassir PİN kodu 4 rəqəm olmalı və asan təxmin edilən ardıcıllıqdan ibarət olmamalıdır.');
    }

    const bonusValueInput = bonusMode === 'percent' ? body.bonus_percent : body.bonus_fixed_amount;
    const bonusValue = Number(bonusValueInput);
    if (
      bonusMode !== 'text' && (
      bonusValueInput === undefined ||
      bonusValueInput === null ||
      (typeof bonusValueInput === 'string' && !bonusValueInput.trim()) ||
      !(typeof bonusValueInput === 'number' || typeof bonusValueInput === 'string') ||
      !Number.isFinite(bonusValue) ||
      bonusValue < 0 ||
      Math.round(bonusValue * 100) !== bonusValue * 100 ||
      (bonusMode === 'percent' && bonusValue > 100) ||
      (bonusMode === 'fixed' && bonusValue > 99999999.99)
      )
    ) {
      return fieldError(
        'bonusValueInput',
        bonusMode === 'percent'
          ? 'Bonus faizi 0-100 arası olmalıdır.'
          : 'Bonus dəyərini düzgün daxil edin.'
      );
    }
    if (body.menu_json !== undefined && (!body.menu_json || typeof body.menu_json !== 'object')) {
      return fieldError('menuInput', 'Menyu JSON formatında obyekt və ya siyahı olmalıdır.');
    }
    const textFields = [
      { key: 'name', field: 'restaurantNameInput', minimum: 2, maximum: 200 },
      { key: 'about', field: 'aboutInput', minimum: 2, maximum: 10000, optional: true },
      { key: 'address', field: 'addressInput', minimum: 2, maximum: 1000 },
      { key: 'bonus_description', field: 'bonusDescriptionInput', minimum: 0, maximum: 500, optional: true },
      { key: 'phone', field: 'restaurantPhoneInput', minimum: 0, maximum: 50, optional: true },
      { key: 'instagram', field: 'instagramInput', minimum: 0, maximum: 255, optional: true }
    ];
    for (const textField of textFields) {
      const error = validateTextField(body[textField.key], textField);
      if (error) return fieldError(textField.field, error);
    }

    const { url, key } = getSupabaseConfig();
    let rows;
    try {
      rows = await sbFetch(
        url,
        key,
        `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=id,slug,parent_restaurant_id,admin_code,pin_code,bonus_fixed_amount,bonus_percent`
      );
    } catch (schemaError) {
      if (!['42703', 'PGRST204'].includes(schemaError.code)) throw schemaError;
      rows = await sbFetch(
        url,
        key,
        `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=id,slug,admin_code,pin_code,bonus_fixed_amount,bonus_percent`
      );
    }

    const existing = rows?.[0];
    if (!existing) {
      return { statusCode: 404, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Restoran tapılmadı.' }) };
    }

    if (!String(existing.admin_code || '').trim()) {
      return { statusCode: 403, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Bu restoran üçün admin giriş kodu təyin edilməyib.', code: 'ADMIN_CODE_NOT_CONFIGURED' }) };
    }
    if (!constantTimeEqual(String(existing.admin_code || '').trim(), accessCode)) {
      return { statusCode: 401, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Xüsusi giriş kodu yanlışdır.' }) };
    }

    const patchPayload = {
      stamp_goal: stampGoal,
      bonus_mode: bonusMode,
      bonus_mode_text: bonusModeText,
      reward_text: rewardTextResult.value,
      bonus_description: String(body.bonus_description ?? '').trim(),
      name: String(body.name ?? '').trim(),
      about: String(body.about ?? '').trim(),
      address: String(body.address ?? '').trim(),
      phone: String(body.phone ?? '').trim(),
      instagram: String(body.instagram ?? '').trim(),
      campaign_default_hours: campaignHours,
      campaign_default_message: campaignMessage,
      stamp_card_theme: stampCardTheme
    };
    if (existing.parent_restaurant_id) {
      for (const field of ['stamp_goal', 'bonus_mode', 'bonus_mode_text', 'reward_text', 'bonus_description', 'stamp_card_theme', 'bonus_fixed_amount', 'bonus_percent']) {
        delete patchPayload[field];
      }
    }
    if (body.menu_json !== undefined) patchPayload.menu_json = body.menu_json;
    if (cashierPin) patchPayload.pin_code = cashierPin;

    if (bonusMode === 'percent') patchPayload.bonus_percent = bonusValue;
    if (bonusMode === 'fixed') patchPayload.bonus_fixed_amount = bonusValue;

    let updated;
    const omittedSettings = new Set();
    const updatePayload = { ...patchPayload };
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        updated = await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(existing.id)}`, {
          method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(updatePayload)
        });
        break;
      } catch (error) {
        if (!['42703', 'PGRST204'].includes(error.code)) throw error;
        const detail = String(error.message || '');
        const missingMatch = /(?:column|the)\s+["']?([a-z_]+)["']?/i.exec(detail);
        const missingColumn = missingMatch?.[1] || '';
        const columnsToOmit = missingColumn === 'campaign_default_hours' || missingColumn === 'campaign_default_message'
          ? ['campaign_default_hours', 'campaign_default_message']
          : missingColumn === 'bonus_description' ? [missingColumn]
          : missingColumn === 'bonus_mode_text' ? [missingColumn]
          : missingColumn === 'stamp_card_theme' ? [missingColumn] : [];
        if (!columnsToOmit.length || columnsToOmit.every(column => !(column in updatePayload))) throw error;
        columnsToOmit.forEach(column => { delete updatePayload[column]; omittedSettings.add(column); });
      }
    }
    if (!updated) throw new Error('Restoran ayarları yadda saxlanmadı.');

    const updatedRow = updated?.[0];
    if (!updatedRow) {
      return { statusCode: 404, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Restoran ayarları yenilənmədi.' }) };
    }
    const { admin_code, pin_code, ...safeUpdated } = updatedRow;

    const warnings = [];
    if (omittedSettings.has('campaign_default_hours') || omittedSettings.has('campaign_default_message')) {
      warnings.push('Kampaniya standartları 20261128200000_customer_phones_campaigns.sql migration-ı tətbiq edilənədək saxlanmadı.');
    }
    if (omittedSettings.has('stamp_card_theme')) {
      warnings.push('Kart dizaynı 20261201110000_card_design_and_qr_color.sql migration-ı tətbiq edilənədək saxlanmadı.');
    }
    if (omittedSettings.has('bonus_description')) warnings.push('Bonus təsviri üçün 20261202100000_restaurant_payment_and_bonus_text.sql migration-ını tətbiq edin.');
    if (omittedSettings.has('bonus_mode_text')) warnings.push('Bonus mətn rejimi üçün 20261202120000_add_bonus_mode_text.sql migration-ını tətbiq edin.');
    return {
      statusCode: 200,
      headers: JSON_HEADERS,
      body: JSON.stringify({ restaurant: safeUpdated, warning: warnings.join(' ') || null })
    };

  } catch (err) {
    console.error('update-restaurant error:', err);
    return {
      statusCode: ['42703', '42P01', 'PGRST204'].includes(err.code) ? 503 : 500,
      headers: JSON_HEADERS,
      body: JSON.stringify({ error: getSupabaseErrorMessage(err), code: err.code || 'SERVER_ERROR' })
    };
  }

  }
}

const service = new UpdateRestaurantService();
exports.handler = event => service.execute(event);

exports.handler = secureHandler('update-restaurant', {
  limit: 20,
  maxBodyBytes: 524288,
  preserveServerErrorResponse: true
}, exports.handler);

exports.Service = UpdateRestaurantService;
