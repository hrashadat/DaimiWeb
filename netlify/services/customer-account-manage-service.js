const { SupabaseRepository } = require('../repositories/supabase-repository');
const { AuthService } = require('../lib/customer-credentials');
const { normalizeAzerbaijanPhone } = require('../lib/phone');
const { encodeQueryValue, isValidUuid, parseJsonObject } = require('../lib/request');
const { secureHandler } = require('../lib/security');

const response = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });

class CustomerAccountManageService {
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
  const customerId = String(body?.customer_id || '').trim();
  const currentCode = typeof body?.current_code === 'string' ? body.current_code : '';
  const action = body?.action;
  if (!isValidUuid(customerId) || !isValidAccessCode(currentCode) || !['change_code', 'delete_account'].includes(action)) return response(400, { error: 'Sorğu məlumatı yanlışdır.' });
  if (action === 'change_code' && !isValidAccessCode(body?.new_code)) return response(400, { error: 'Yeni kod 4–32 simvol olmalı və boşluq daşımamalıdır.' });

  try {
    const { url, key } = getSupabaseConfig();
    const columns = await getCustomerColumns(url, key);
    const { accountColumn, credentialColumns } = resolveCustomerSchemaColumns(columns);
    const select = [...new Set(['id', 'phone', accountColumn, ...credentialColumns])].join(',');
    const profiles = await sbFetch(url, key, `customers?id=eq.${encodeQueryValue(customerId)}&select=${select}&limit=1`);
    const profile = profiles?.[0];
    if (!profile?.phone) return response(404, { error: 'Hesab tapılmadı.' });
    const valid = await Promise.all(credentialColumns.map(column => profile[column] ? verifyAccessCode(currentCode, profile[column]) : false));
    if (!valid.some(Boolean)) return response(401, { error: 'Hazırkı kod yanlışdır.' });

    const localPhone = normalizeAzerbaijanPhone(profile.phone);
    const phoneValues = localPhone ? [...new Set([localPhone, `+994${localPhone}`, `0${localPhone}`])] : [profile.phone];
    const linkedRows = await Promise.all(phoneValues.map(phone => sbFetch(url, key, `customers?phone=eq.${encodeQueryValue(phone)}&select=id`)));
    const ids = [...new Set([customerId, ...linkedRows.flatMap(rows => (rows || []).map(row => row.id))].filter(isValidUuid))];
    const idFilter = `in.(${ids.map(encodeQueryValue).join(',')})`;
    if (action === 'change_code') {
      const nextHash = await hashAccessCode(body.new_code);
      for (const column of credentialColumns) {
        await sbFetch(url, key, `customers?id=${idFilter}`, { method: 'PATCH', body: JSON.stringify({ [column]: nextHash }), headers: { Prefer: 'return=minimal' } });
      }
      return response(200, { ok: true });
    }

    await sbFetch(url, key, `customers?id=${idFilter}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    return response(200, { ok: true });
  } catch (error) {
    console.error('customer-account-manage error:', error.code || error.message);
    return response(500, { error: 'Hesab əməliyyatını tamamlamaq mümkün olmadı.' });
  }

  }
}

const service = new CustomerAccountManageService();
exports.handler = secureHandler('customer-account-manage', { limit: 6, windowSeconds: 300, maxBodyBytes: 4096 }, event => service.execute(event));

exports.Service = CustomerAccountManageService;
