'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Service: CustomerLoginService } = require('../netlify/services/customer-login-service');
const { AuthService } = require('../netlify/lib/customer-credentials');

const request = (body = {}) => ({
  httpMethod: 'POST',
  body: JSON.stringify({ slug: 'test', phone: '501234567', access_code: 'abcd', ...body })
});

function createRepository({ schema, customer, configError, schemaError } = {}) {
  const auth = new AuthService();
  const calls = [];
  const result = {
    calls,
    getConfig() {
      if (configError) throw configError;
      return { url: 'https://example.supabase.co/rest/v1/', key: 'test-key' };
    },
    async fetch(_url, _key, path, options = {}) {
      calls.push({ path, options });
      if (path === '') {
        if (schemaError) throw schemaError;
        return schema || { components: { schemas: { 'public.customers': { properties: {
          id: {}, phone: {}, access_code: {}
        } } } } };
      }
      if (path.startsWith('restaurants?')) {
        if (path.includes('bonus_percent')) throw Object.assign(new Error('column restaurants.bonus_percent does not exist'), { code: '42703' });
        return [{ id: 'restaurant-1', stamp_goal: 5, bonus_mode: 'fixed' }];
      }
      if (path.startsWith('customers?')) {
        const row = result.customer || customer;
        return row ? [{ ...row }] : [];
      }
      if (path.startsWith('loyalty_cards?') && path.endsWith('&select=id')) return [];
      if (path === 'loyalty_cards' && options.method === 'POST') return [];
      if (path.startsWith('loyalty_cards?')) {
        if (path.includes('bonus_carryover')) throw Object.assign(new Error('column loyalty_cards.bonus_carryover does not exist'), { code: '42703' });
        return [{ id: 'card-1', stamps_count: 2, total_spent: 0 }];
      }
      throw new Error(`Unexpected repository path: ${path}`);
    },
    auth
  };
  return result;
}

test('valid login works with optional customer, restaurant, and card columns absent', async () => {
  const repository = createRepository();
  const hash = await repository.auth.hashAccessCode('abcd');
  repository.customer = { id: 'customer-1', phone: '501234567', access_code: hash };
  const service = new CustomerLoginService({ repository });
  const response = await service.execute(request());
  assert.equal(response.statusCode, 200);
  const payload = JSON.parse(response.body);
  assert.equal(payload.customer.id, 'customer-1');
  assert.equal(payload.customer.account_name, '501234567');
  assert.equal(payload.card.stamps_count, 2);
  const customerSelect = repository.calls.find(call => call.path.startsWith('customers?')).path;
  assert.match(customerSelect, /select=id,access_code,phone/);
  assert.doesNotMatch(customerSelect, /restaurant_id|account_name|first_name|last_name/);
  assert.ok(repository.calls.some(call => call.path.includes('bonus_percent')));
  assert.ok(repository.calls.some(call => call.path.includes('bonus_carryover')));
});

test('invalid credentials preserve the 401 response', async () => {
  const repository = createRepository({ customer: { id: 'customer-1', phone: '501234567', access_code: 'bad-hash' } });
  const service = new CustomerLoginService({ repository });
  const response = await service.execute(request());
  assert.equal(response.statusCode, 401);
  assert.deepEqual(JSON.parse(response.body), { error: 'Telefon nömrəsi və ya kod yanlışdır.' });
});

test('malformed customer schema maps to 503 without exposing schema details', async () => {
  const repository = createRepository({ schema: { definitions: {} } });
  const response = await new CustomerLoginService({ repository }).execute(request());
  assert.equal(response.statusCode, 503);
  assert.equal(JSON.parse(response.body).error, 'Xidmət müvəqqəti əlçatan deyil.');
  assert.doesNotMatch(response.body, /customers cədvəl/i);
});

test('Supabase schema errors map to 503', async () => {
  const repository = createRepository({ schemaError: Object.assign(new Error('column customers.phone does not exist'), { code: '42703' }) });
  const response = await new CustomerLoginService({ repository }).execute(request());
  assert.equal(response.statusCode, 503);
});

test('Supabase network/DNS failures map to 503 with an actionable private log', async () => {
  const repository = createRepository();
  const networkError = new TypeError('fetch failed', { cause: Object.assign(new Error('getaddrinfo ENOTFOUND api.example.test'), { code: 'ENOTFOUND' }) });
  repository.fetch = async () => { throw networkError; };
  const previous = console.error;
  let logged;
  console.error = (_label, details) => { logged = details; };
  try {
    const response = await new CustomerLoginService({ repository }).execute(request());
    assert.equal(response.statusCode, 503);
    assert.equal(JSON.parse(response.body).code, 'SUPABASE_UNAVAILABLE');
    assert.doesNotMatch(response.body, /ENOTFOUND|api\.example|fetch failed/);
    assert.equal(logged.stage, 'restaurant lookup');
    assert.equal(logged.cause.code, 'ENOTFOUND');
    assert.match(logged.cause.message, /api\.example\.test/);
  } finally {
    console.error = previous;
  }
});

test('missing Supabase environment configuration maps to 503', async () => {
  const repository = createRepository({ configError: new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY') });
  const response = await new CustomerLoginService({ repository }).execute(request());
  assert.equal(response.statusCode, 503);
  assert.doesNotMatch(response.body, /SUPABASE|SERVICE_ROLE_KEY/);
});

test('invalid request preserves the 400 response', async () => {
  const repository = createRepository();
  const response = await new CustomerLoginService({ repository }).execute(request({ slug: 'bad slug' }));
  assert.equal(response.statusCode, 400);
});

test('server logs include stage and actionable error details while response stays generic', async () => {
  const repository = createRepository();
  repository.fetch = async () => { throw Object.assign(new Error('database detail'), { code: 'XX000' }); };
  const previous = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args);
  try {
    const response = await new CustomerLoginService({ repository }).execute(request());
    assert.equal(response.statusCode, 500);
    assert.equal(JSON.parse(response.body).error, 'Xidmət müvəqqəti əlçatan deyil.');
    assert.doesNotMatch(response.body, /database detail|stack|stage/);
    assert.equal(logs[0][1].stage, 'restaurant lookup');
    assert.equal(logs[0][1].code, 'XX000');
    assert.equal(logs[0][1].message, 'database detail');
    assert.match(logs[0][1].stack, /Error: database detail/);
  } finally {
    console.error = previous;
  }
});
