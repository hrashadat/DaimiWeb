const { SupabaseRepository } = require('../repositories/supabase-repository');
const { AuthService } = require('../lib/customer-credentials');
const { getSupabaseConfig, getSupabaseErrorMessage, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');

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
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
    const authService = new AuthService({ repository: this.repository });
    const getCustomerColumns = (...args) => authService.getCustomerColumns(...args);
    const resolveCustomerSchemaColumns = (...args) => authService.resolveCustomerSchemaColumns(...args);
    const verifyAccessCode = (...args) => authService.verifyAccessCode(...args);
    const hashAccessCode = (...args) => authService.hashAccessCode(...args);
    const isValidAccessCode = (...args) => authService.isValidAccessCode(...args);
    const normalizeAccountName = (...args) => authService.normalizeAccountName(...args);
    const isValidAccountName = (...args) => authService.isValidAccountName(...args);

  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Method Not Allowed' });
  }

  try {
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
    const accessCode = typeof body.access_code === 'string' ? body.access_code : '';
    const rawPhone = typeof body.phone === 'string' ? body.phone : '';
    const phone = normalizeAzerbaijanPhone(rawPhone);
    if (!phone) return jsonResponse(400, { error: 'Telefonu 50-123-45-67 formatında daxil edin.' });
    const legacyToken = typeof body.legacy_visitor_token === 'string' ? body.legacy_visitor_token.trim() : '';
    if (!isValidRestaurantSlug(slug) || legacyToken.length > 180) {
      return jsonResponse(400, { error: 'Sorğu məlumatı etibarsızdır.' });
    }
    if (Array.from(rawFullName).length < 3 || Array.from(rawFullName).length > 80 || !/^[\p{L} ]+$/u.test(rawFullName) || fullNameWords.length < 2) {
      return jsonResponse(400, { error: 'Ad Soyad olaraq həm adınızı, həm də soyadınızı daxil edin. Yalnız hərflər və boşluq istifadə edin (məsələn, Aysel Məmmədova).'});
    }
    if (!isValidAccessCode(accessCode)) {
      return jsonResponse(400, { error: 'Kod 4–32 simvoldan ibarət olmalıdır.' });
    }

    const { url, key } = getSupabaseConfig();
    const restaurants = await sbFetch(
      url,
      key,
      `restaurants?slug=eq.${encodeQueryValue(slug)}&is_active=eq.true&select=id`
    );
    const restaurant = restaurants?.[0];
    if (!restaurant) {
      return jsonResponse(404, { error: 'Restoran tapılmadı.' });
    }

    const customerColumns = await getCustomerColumns(url, key);
    const { accountColumn, credentialColumns } = resolveCustomerSchemaColumns(customerColumns);

    const accessCodeHash = await hashAccessCode(accessCode);
    const knownSelect = [...new Set(['id', accountColumn, ...credentialColumns, ...['first_name', 'last_name', 'phone'].filter(column => customerColumns.has(column))])];
    const knownAccounts = await sbFetch(url, key,
      `customers?phone=eq.${encodeQueryValue(phone)}&select=${knownSelect.join(',')}&limit=10`);
    let matchedAccount = null;
    for (const candidate of knownAccounts || []) {
      for (const column of credentialColumns) {
        if (candidate[column] && await verifyAccessCode(accessCode, candidate[column])) { matchedAccount = candidate; break; }
      }
      if (matchedAccount) break;
    }
    if (knownAccounts?.length && !matchedAccount) return jsonResponse(409, { error: 'Bu telefonla hesab artıq var. Mövcud giriş kodunuzla daxil olun.' });
    if (matchedAccount) {
      await new CustomerCardRepository({ repository: this.repository }).ensure(url, key, restaurant.id, matchedAccount.id, legacyToken);
      return jsonResponse(200, { customer: { id: matchedAccount.id, account_name: matchedAccount[accountColumn] || matchedAccount.phone, first_name: matchedAccount.first_name || fullName, last_name: matchedAccount.last_name || '', phone: matchedAccount.phone || phone } });
    }
    const customerData = {
      restaurant_id: restaurant.id,
      [accountColumn]: phone
    };
    const writableCredentialColumns = credentialColumns.filter(column => column !== 'pin_hash');
    const targetCredentialColumns = writableCredentialColumns.length ? writableCredentialColumns : credentialColumns;
    targetCredentialColumns.forEach(column => {
      customerData[column] = accessCodeHash;
    });
    if (customerColumns.has('first_name')) customerData.first_name = fullName;
    if (customerColumns.has('last_name')) customerData.last_name = '';
    if (customerColumns.has('phone')) customerData.phone = phone;
    const responseColumns = ['id', accountColumn, 'first_name', 'last_name', 'phone']
      .filter(column => customerColumns.has(column));
    let customer;
    try {
      const inserted = await sbFetch(url, key, `customers?select=${responseColumns.join(',')}`, {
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
    await new CustomerCardRepository({ repository: this.repository }).ensure(url, key, restaurant.id, customer.id, legacyToken);

    return jsonResponse(201, {
      customer: {
        id: customer.id,
        account_name: customer[accountColumn],
        first_name: customer.first_name || fullName,
        last_name: customer.last_name || '',
        phone: customer.phone || null
      }
    });
  } catch (error) {
    console.error('customer-register error:', {
      status: error.status || null,
      code: error.code || null,
      message: error.message || 'Naməlum xəta.',
      details: error.details || null,
      hint: error.hint || null,
      cause: error.cause?.code || error.cause?.message || null
    });
    return jsonResponse(['42703', '42P01', 'PGRST204'].includes(error.code) ? 503 : 500, {
      error: getSupabaseErrorMessage(error),
      code: error.code || 'SERVER_ERROR'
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
