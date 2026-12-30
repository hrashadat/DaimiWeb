'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { AuthService } = require('../netlify/lib/customer-credentials');
const { SecurityService } = require('../netlify/lib/security');
const { Service: CustomerAccountLoginService } = require('../netlify/services/customer-account-login-service');

const validCode = '4816';
const customerId = '11111111-1111-4111-8111-111111111111';
const schema = {
  components: {
    schemas: {
      'public.customers': {
        properties: { id: {}, phone: {}, access_code: {} }
      }
    }
  }
};

async function createService({ openApi = schema, storedCode = validCode, config = { url: 'https://example.supabase.co', key: 'service-role-key' } } = {}) {
  const auth = new AuthService();
  const storedHash = await auth.hashAccessCode(storedCode);
  const repository = {
    getConfig() {
      if (config instanceof Error) throw config;
      return config;
    },
    async fetch(_url, _key, resource) {
      if (resource === '') return openApi;
      if (resource.includes('phone=eq.507093370')) {
        return [{ id: customerId, phone: '507093370', access_code: storedHash }];
      }
      return [];
    }
  };
  return new CustomerAccountLoginService({ repository });
}

async function invoke(service, phone = '50-709-33-70', accessCode = validCode) {
  return service.execute({
    httpMethod: 'POST',
    body: JSON.stringify({ phone, access_code: accessCode }),
    headers: {}
  });
}

test('valid login works without optional name or restaurant columns', async () => {
  const service = await createService();
  const response = await invoke(service);
  assert.equal(response.statusCode, 200);
  const body = JSON.parse(response.body);
  assert.deepEqual(body.customer, {
    id: customerId,
    account_name: '507093370',
    first_name: '',
    last_name: '',
    phone: '507093370'
  });
});

test('wrong credentials return 401', async () => {
  const service = await createService();
  const response = await invoke(service, '50-709-33-70', 'wrong-code');
  assert.equal(response.statusCode, 401);
  assert.deepEqual(JSON.parse(response.body), { error: 'Telefon nömrəsi və ya kod yanlışdır.' });
});

test('invalid phone or access-code shape returns 400', async () => {
  const service = await createService();
  const response = await invoke(service, 'bad-phone', '123');
  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /Telefon nömrəsi/);
});

test('unrecognized customer schema returns 503 without exposing schema details', async () => {
  const service = await createService({ openApi: { components: { schemas: {} } } });
  const response = await invoke(service);
  assert.equal(response.statusCode, 503);
  assert.equal(JSON.parse(response.body).code, 'SERVER_ERROR');
  assert.doesNotMatch(response.body, /sütunları tapılmadı/);
});

test('missing Supabase environment configuration returns 503 safely', async () => {
  const service = await createService({ config: new Error('SUPABASE_URL və ya SUPABASE_SERVICE_ROLE_KEY təyin edilməyib.') });
  const response = await invoke(service);
  assert.equal(response.statusCode, 503);
  assert.equal(JSON.parse(response.body).error, 'Giriş xidməti müvəqqəti əlçatan deyil.');
});

test('service logs message, code, and stack but omits them from client response', async () => {
  const service = await createService();
  service.repository.fetch = async () => { const error = new Error('Database connection failed'); error.code = 'ECONNRESET'; throw error; };
  const entries = [];
  const originalError = console.error;
  console.error = (...args) => entries.push(args);
  try {
    const response = await invoke(service);
    assert.equal(response.statusCode, 500);
    assert.doesNotMatch(response.body, /Database connection failed|Error:/);
    const details = entries[0][1];
    assert.equal(details.message, 'Database connection failed');
    assert.equal(details.code, 'ECONNRESET');
    assert.match(details.stack, /Database connection failed/);
  } finally {
    console.error = originalError;
  }
});

test('secureHandler keeps generic client errors and logs full exception details', async () => {
  const security = new SecurityService({ rateLimiter: async () => true });
  const handler = security.secureHandler('test-login', { methods: ['POST'] }, async () => {
    const error = new Error('Internal diagnostic');
    error.code = 'E_TEST';
    throw error;
  });
  const entries = [];
  const originalError = console.error;
  console.error = (...args) => entries.push(args);
  try {
    const response = await handler({ httpMethod: 'POST', headers: {}, body: '{}' });
    assert.equal(response.statusCode, 500);
    assert.deepEqual(JSON.parse(response.body), { error: 'Xidmət müvəqqəti əlçatan deyil.', code: 'SERVER_ERROR' });
    assert.equal(entries[0][1].message, 'Internal diagnostic');
    assert.equal(entries[0][1].code, 'E_TEST');
    assert.match(entries[0][1].stack, /Internal diagnostic/);
  } finally {
    console.error = originalError;
  }
});
