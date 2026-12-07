const { SupabaseRepository } = require('../repositories/supabase-repository');
const { AuthService } = require('../lib/customer-credentials');
const { normalizeAzerbaijanPhone } = require('../lib/phone');
const { encodeQueryValue, parseJsonObject } = require('../lib/request');
const { secureHandler } = require('../lib/security');

class CustomerAccountLoginService {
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

  const body = parseJsonObject(event.body);
  const phone = normalizeAzerbaijanPhone(body?.phone);
  const accessCode = typeof body?.access_code === 'string' ? body.access_code : '';
  if (!phone || !isValidAccessCode(accessCode)) return { statusCode: 400, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Telefon nömrəsi və 4–32 simvolluq giriş kodu tələb olunur.' }) };
  try {
    const { url, key } = getSupabaseConfig();
    const columns = await getCustomerColumns(url, key);
    const { accountColumn, credentialColumns } = resolveCustomerSchemaColumns(columns);
    const select = [...new Set(['id', accountColumn, ...credentialColumns, ...['first_name', 'last_name', 'phone'].filter(name => columns.has(name))])];
    const candidates = [];
    for (const phoneValue of [...new Set([phone, `+994${phone}`, `0${phone}`])]) {
      const rows = await sbFetch(url, key, `customers?phone=eq.${encodeQueryValue(phoneValue)}&select=${select.join(',')}&limit=30`);
      candidates.push(...(rows || []));
    }
    for (const profile of candidates) {
      for (const column of credentialColumns) {
        if (profile[column] && await verifyAccessCode(accessCode, profile[column])) {
          return { statusCode: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify({ customer: { id: profile.id, account_name: profile[accountColumn] || profile.phone || phone, first_name: profile.first_name || '', last_name: profile.last_name || '', phone: profile.phone || phone } }) };
        }
      }
    }
    return { statusCode: 401, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Telefon nömrəsi və ya kod yanlışdır.' }) };
  } catch (error) {
    console.error('customer-account-login error:', error.code || error.message);
    return { statusCode: ['42703', '42P01', 'PGRST204'].includes(error.code) ? 503 : 500, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Hesaba daxil olmaq mümkün olmadı.', code: error.code || 'SERVER_ERROR' }) };
  }

  }
}

const service = new CustomerAccountLoginService();
exports.handler = secureHandler('customer-account-login', { limit: 8, windowSeconds: 300, maxBodyBytes: 4096, preserveServerErrorResponse: true }, event => service.execute(event));

exports.Service = CustomerAccountLoginService;
