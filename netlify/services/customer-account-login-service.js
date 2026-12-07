const { SupabaseRepository } = require('../repositories/supabase-repository');
const { AuthService } = require('../lib/customer-credentials');
const { normalizeAzerbaijanPhone } = require('../lib/phone');
const { encodeQueryValue, parseJsonObject } = require('../lib/request');
const { secureHandler } = require('../lib/security');

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const SCHEMA_ERROR_CODES = new Set(['42703', '42P01', 'PGRST204', 'PGRST205']);

function isConfigurationError(error) {
  return /SUPABASE_(?:URL|SERVICE_ROLE_KEY)/i.test(String(error?.message || ''));
}

function isCustomerSchemaError(error) {
  return SCHEMA_ERROR_CODES.has(error?.code) ||
    /CUSTOMER_SCHEMA_UNAVAILABLE|customers cədvəlində|customers cədvəlinin sütunları/i.test(String(error?.message || ''));
}

class CustomerAccountLoginService {
  constructor({ repository = new SupabaseRepository() } = {}) {
    this.repository = repository;
  }

  async execute(event) {
    let phase = 'request validation';
    try {
      const body = parseJsonObject(event?.body);
      const phone = normalizeAzerbaijanPhone(body?.phone);
      const accessCode = typeof body?.access_code === 'string' ? body.access_code : '';
      const auth = new AuthService({ repository: this.repository });
      if (!phone || !auth.isValidAccessCode(accessCode)) {
        return {
          statusCode: 400,
          headers: JSON_HEADERS,
          body: JSON.stringify({ error: 'Telefon nömrəsi və 4–32 simvolluq giriş kodu tələb olunur.' })
        };
      }

      phase = 'Supabase configuration';
      const { url, key } = this.repository.getConfig();
      phase = 'customer schema lookup';
      const columns = await auth.getCustomerColumns(url, key);
      const { accountColumn, credentialColumns } = auth.resolveAccountLoginColumns(columns);
      const select = [...new Set([
        'id',
        ...(accountColumn ? [accountColumn] : []),
        ...credentialColumns,
        ...['first_name', 'last_name', 'phone'].filter(name => columns.has(name))
      ])];
      const candidates = [];
      phase = 'customer phone lookup';
      for (const phoneValue of [...new Set([phone, `+994${phone}`, `0${phone}`])]) {
        const rows = await this.repository.fetch(
          url,
          key,
          `customers?phone=eq.${encodeQueryValue(phoneValue)}&select=${select.join(',')}&limit=30`
        );
        candidates.push(...(rows || []));
      }

      phase = 'access-code verification';
      for (const profile of candidates) {
        for (const column of credentialColumns) {
          if (profile[column] && await auth.verifyAccessCode(accessCode, profile[column])) {
            return {
              statusCode: 200,
              headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
              body: JSON.stringify({ customer: {
                id: profile.id,
                account_name: (accountColumn && profile[accountColumn]) || profile.phone || phone,
                first_name: profile.first_name || '',
                last_name: profile.last_name || '',
                phone: profile.phone || phone
              } })
            };
          }
        }
      }
      return {
        statusCode: 401,
        headers: JSON_HEADERS,
        body: JSON.stringify({ error: 'Telefon nömrəsi və ya kod yanlışdır.' })
      };
    } catch (error) {
      // Keep diagnostics server-side; request values and credentials are never logged.
      console.error('customer-account-login error:', {
        phase,
        message: error?.message || String(error),
        code: error?.code || null,
        stack: error?.stack || null
      });
      const unavailable = isConfigurationError(error) || isCustomerSchemaError(error);
      return {
        statusCode: unavailable ? 503 : 500,
        headers: JSON_HEADERS,
        body: JSON.stringify({
          error: unavailable ? 'Giriş xidməti müvəqqəti əlçatan deyil.' : 'Hesaba daxil olmaq mümkün olmadı.',
          code: error?.code || 'SERVER_ERROR'
        })
      };
    }
  }
}

const service = new CustomerAccountLoginService();
exports.handler = secureHandler(
  'customer-account-login',
  { limit: 8, windowSeconds: 300, maxBodyBytes: 4096, preserveServerErrorResponse: true },
  event => service.execute(event)
);

exports.Service = CustomerAccountLoginService;
