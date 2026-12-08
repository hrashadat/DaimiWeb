const { SupabaseRepository } = require('../repositories/supabase-repository');
const { CustomerCardRepository } = require('../lib/customer-cards');
const { AuthService } = require('../lib/customer-credentials');
const { encodeQueryValue, isValidRestaurantSlug, parseJsonObject } = require('../lib/request');
const { normalizeAzerbaijanPhone } = require('../lib/phone');
const { secureHandler } = require('../lib/security');

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' };

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: { ...JSON_HEADERS, 'Cache-Control': 'no-store' },
    body: JSON.stringify(body)
  };
}

class CustomerRegisterService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    let stage = 'method validation';
    let restaurant = null;
    if (event.httpMethod !== 'POST') return jsonResponse(405, { error: 'Method Not Allowed' });
    try {
    stage = 'request parsing';
    const body = parseJsonObject(event.body);
    if (!body) {
      return jsonResponse(400, { error: 'Sorğu məlumatı etibarsızdır.' });
    }

    const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    const nameInput = body.full_name ?? body.account_name;
    const rawFullName = typeof nameInput === 'string' ? nameInput.normalize('NFKC').trim().replace(/\s+/gu, ' ') : '';
    const fullNameWords = rawFullName.split(' ').filter(Boolean);
    const fullName = fullNameWords.map(word => {
      const lower = word.toLocaleLowerCase('az-AZ');
      return lower.replace(/^\p{L}/u, first => first.toLocaleUpperCase('az-AZ'));
    }).join(' ');
    const [firstName, ...lastNameParts] = fullName.split(' ');
    const lastName = lastNameParts.join(' ');
    const accessCode = typeof body.access_code === 'string' ? body.access_code : '';
    const authService = new AuthService({ repository: this.repository });
    const rawPhone = typeof body.phone === 'string' ? body.phone : '';
    const phone = normalizeAzerbaijanPhone(rawPhone);
    if (!phone) return jsonResponse(400, { error: 'Telefonu 50-123-45-67 formatında daxil edin.' });
    const legacyToken = typeof body.legacy_visitor_token === 'string' ? body.legacy_visitor_token.trim() : '';
    if ((slug && !isValidRestaurantSlug(slug)) || legacyToken.length > 180) {
      return jsonResponse(400, { error: 'Sorğu məlumatı etibarsızdır.' });
    }
    if (Array.from(rawFullName).length < 3 || Array.from(rawFullName).length > 80 || !/^[\p{L} ]+$/u.test(rawFullName) || fullNameWords.length < 2) {
      return jsonResponse(400, { error: 'Ad Soyad olaraq həm adınızı, həm də soyadınızı daxil edin. Yalnız hərflər və boşluq istifadə edin (məsələn, Aysel Məmmədova).'});
    }
    if (!authService.isValidAccessCode(accessCode)) {
      return jsonResponse(400, { error: 'Kod 4–32 simvoldan ibarət olmalı və boşluq daşımamalıdır.' });
    }

    stage = 'Supabase configuration';
    const { url, key } = this.repository.getConfig();
    restaurant = slug
      ? (await this.repository.fetch(url, key, `restaurants?slug=eq.${encodeQueryValue(slug)}&is_active=eq.true&select=id`))?.[0] || null
      : null;
    if (slug && restaurant) {
      stage = 'optional branch lookup';
      try {
        const branchRows = await this.repository.fetch(url, key, `restaurants?id=eq.${encodeQueryValue(restaurant.id)}&select=parent_restaurant_id&limit=1`);
        restaurant.parent_restaurant_id = branchRows?.[0]?.parent_restaurant_id || null;
      } catch (error) {
        if (!['42703', 'PGRST204'].includes(error.code)) throw error;
        restaurant.parent_restaurant_id = null;
      }
    }
    if (slug && !restaurant) return jsonResponse(404, { error: 'Restoran tapılmadı.' });

    stage = 'customer schema lookup';
    const customerColumns = await authService.getCustomerColumns(url, key);
    const { accountColumn, credentialColumns } = authService.resolveAccountLoginColumns(customerColumns);

    stage = 'existing account lookup';
    const accessCodeHash = await authService.hashAccessCode(accessCode);
    const knownSelect = [...new Set(['id', ...(accountColumn ? [accountColumn] : []), ...credentialColumns, ...['first_name', 'last_name', 'phone'].filter(column => customerColumns.has(column))])];
    const knownAccounts = await this.repository.fetch(url, key,
      `customers?phone=eq.${encodeQueryValue(phone)}&select=${knownSelect.join(',')}&limit=10`);
    let matchedAccount = null;
    for (const candidate of knownAccounts || []) {
      for (const column of credentialColumns) {
        if (candidate[column] && await authService.verifyAccessCode(accessCode, candidate[column])) { matchedAccount = candidate; break; }
      }
      if (matchedAccount) break;
    }
    if (knownAccounts?.length && !matchedAccount) return jsonResponse(409, { error: 'Bu telefonla hesab artıq var. Mövcud giriş kodunuzla daxil olun.' });
    if (matchedAccount) {
      if (restaurant) await new CustomerCardRepository({ repository: this.repository }).ensure(url, key, restaurant.parent_restaurant_id || restaurant.id, matchedAccount.id, legacyToken);
      return jsonResponse(200, { customer: { id: matchedAccount.id, account_name: (accountColumn && matchedAccount[accountColumn]) || matchedAccount.phone || phone, first_name: matchedAccount.first_name || fullName, last_name: matchedAccount.last_name || '', phone: matchedAccount.phone || phone } });
    }
    stage = 'customer account creation';
    const customerData = {};
    if (restaurant && customerColumns.has('restaurant_id')) customerData.restaurant_id = restaurant.parent_restaurant_id || restaurant.id;
    if (accountColumn) customerData[accountColumn] = phone;
    const writableCredentialColumns = credentialColumns.filter(column => column !== 'pin_hash');
    const targetCredentialColumns = writableCredentialColumns.length ? writableCredentialColumns : credentialColumns;
    targetCredentialColumns.forEach(column => {
      customerData[column] = accessCodeHash;
    });
    if (customerColumns.has('first_name')) customerData.first_name = firstName;
    if (customerColumns.has('last_name')) customerData.last_name = lastName;
    if (customerColumns.has('phone')) customerData.phone = phone;
    const responseColumns = ['id', ...(accountColumn ? [accountColumn] : []), 'first_name', 'last_name', 'phone'].filter(column => customerColumns.has(column));
    let customer;
    try {
      const inserted = await this.repository.fetch(url, key, `customers?select=${responseColumns.join(',')}`, {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(customerData)
      });
      customer = inserted?.[0];
    } catch (error) {
      if (error.code === '23505') {
        return jsonResponse(409, { error: 'Bu telefon nömrəsi artıq qeydiyyatdan keçib. Daxil olun.' });
      }
      throw error;
    }

    if (!customer?.id) throw new Error('Müştəri qeydiyyatı tamamlanmadı.');
    if (restaurant) await new CustomerCardRepository({ repository: this.repository }).ensure(url, key, restaurant.parent_restaurant_id || restaurant.id, customer.id, legacyToken);

    return jsonResponse(201, {
      customer: {
        id: customer.id,
        account_name: (accountColumn && customer[accountColumn]) || customer.phone || phone,
        first_name: customer.first_name || firstName,
        last_name: customer.last_name || lastName,
        phone: customer.phone || null
      }
    });
    } catch (error) {
    console.error('customer-register error:', {
      stage,
      status: error.status || null,
      code: error.code || null,
      message: error.message || 'Naməlum xəta.',
      details: error.details || null,
      hint: error.hint || null,
      cause: error.cause?.code || error.cause?.message || null
    });
    const unavailable = ['42703', '42P01', 'PGRST204', 'PGRST205'].includes(error.code) || stage === 'customer schema lookup' || /SUPABASE_(?:URL|SERVICE_ROLE_KEY)|fetch failed/i.test(String(error.message || ''));
    const missingColumn = error.code === '42703' || error.code === 'PGRST204';
    const notNullColumn = error.code === '23502' ? String(error.message || '').match(/column\s+"?([\w]+)"?/i)?.[1] : null;
    const errorMessage = !restaurant && notNullColumn === 'restaurant_id'
      ? 'Restoran seçmədən hesab yaratmaq üçün Supabase-də 20261208130000_customer_global_accounts_and_restaurant_branches.sql migration-ını tətbiq edin.'
      : stage === 'customer schema lookup'
        ? 'Müştəri hesabı üçün Supabase sxemi hazır deyil. customers cədvəlinin hesab və telefon migration-larını tətbiq edin.'
        : missingColumn
          ? 'Supabase sxemində qeydiyyat üçün tələb olunan sütun tapılmadı. Migration-ları tətbiq edib yenidən cəhd edin.'
          : 'Xidmət müvəqqəti əlçatan deyil.';
    return jsonResponse(unavailable || notNullColumn === 'restaurant_id' ? 503 : 500, {
      error: errorMessage,
      code: error.code || 'SERVER_ERROR',
      stage
    });
  }

  }
}

const service = new CustomerRegisterService();
exports.handler = event => service.execute(event);

exports.handler = secureHandler('customer-register', {
  limit: 20,
  windowSeconds: 60,
  preserveServerErrorResponse: true
}, exports.handler);

exports.Service = CustomerRegisterService;
