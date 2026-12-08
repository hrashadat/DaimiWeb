'use strict';

const { SupabaseRepository } = require('../repositories/supabase-repository');
const { CustomerCardRepository } = require('../lib/customer-cards');
const { AuthService } = require('../lib/customer-credentials');
const { normalizeCard } = require('../lib/loyalty');
const { encodeQueryValue, isValidRestaurantSlug, parseJsonObject } = require('../lib/request');
const { secureHandler } = require('../lib/security');
const { normalizeAzerbaijanPhone } = require('../lib/phone');

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const SCHEMA_ERROR_CODES = new Set(['42703', '42P01', 'PGRST204', 'PGRST205', 'CUSTOMER_SCHEMA_UNAVAILABLE']);

function missingColumn(error) {
  const message = [error?.message, error?.details, error?.hint].filter(Boolean).join(' ');
  return message.match(/column\s+["']?(?:[\w.]+\.)?([\w]+)["']?\s+does not exist/i)?.[1] ||
    message.match(/could not find (?:the )?["']([\w]+)["'] column/i)?.[1] ||
    message.match(/column ["']([\w]+)["'] of relation/i)?.[1] || '';
}

async function fetchWithOptionalColumns(repository, url, key, buildPath, columns, optionalColumns) {
  const selected = [...columns];
  for (let attempt = 0; attempt <= optionalColumns.length; attempt += 1) {
    try {
      return await repository.fetch(url, key, buildPath(selected));
    } catch (error) {
      const absent = missingColumn(error);
      if (!['42703', 'PGRST204'].includes(error?.code) || !optionalColumns.includes(absent) || !selected.includes(absent)) {
        throw error;
      }
      selected.splice(selected.indexOf(absent), 1);
    }
  }
  throw new Error('Optional schema column fallback limit exceeded.');
}

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: { ...JSON_HEADERS, 'Cache-Control': 'no-store' },
    body: JSON.stringify(body)
  };
}

function isConfigurationError(error) {
  return /SUPABASE_(?:URL|SERVICE_ROLE_KEY)|configuration|config(?:uration)? missing/i.test(String(error?.message || ''));
}

function isServiceConfigurationError(error) {
  return error?.status === 401 || error?.status === 403 || isConfigurationError(error);
}

function isUpstreamUnavailable(error) {
  const causeCode = error?.cause?.code;
  return error?.name === 'TypeError' && /fetch failed/i.test(String(error?.message || '')) ||
    ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT'].includes(causeCode);
}

class CustomerLoginService {
  constructor({ repository = new SupabaseRepository() } = {}) {
    this.repository = repository;
  }

  async execute(event = {}) {
    let stage = 'method validation';
    if (event.httpMethod !== 'POST') return jsonResponse(405, { error: 'Method Not Allowed' });

    try {
      stage = 'request parsing';
      const body = parseJsonObject(event.body);
      if (!body) return jsonResponse(400, { error: 'Sorğu məlumatı etibarsızdır.' });

      stage = 'request validation';
      const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
      const accountName = typeof body.account_name === 'string' ? body.account_name.trim() : '';
      const accessCode = typeof body.access_code === 'string' ? body.access_code : '';
      const phone = normalizeAzerbaijanPhone(typeof body.phone === 'string' ? body.phone : '');
      const legacyToken = typeof body.legacy_visitor_token === 'string' ? body.legacy_visitor_token.trim() : '';
      const auth = new AuthService({ repository: this.repository });

      if (!isValidRestaurantSlug(slug) || legacyToken.length > 180) {
        return jsonResponse(400, { error: 'Sorğu məlumatı etibarsızdır.' });
      }
      if (!phone && !accountName) return jsonResponse(400, { error: 'Telefon nömrəsi və giriş kodu tələb olunur.' });
      if (!auth.isValidAccessCode(accessCode)) {
        return jsonResponse(400, { error: 'Kod 4–32 simvoldan ibarət olmalıdır.' });
      }

      stage = 'Supabase configuration';
      const { url, key } = this.repository.getConfig();

      stage = 'restaurant lookup';
      const restaurantColumns = ['id', 'parent_restaurant_id', 'stamp_goal', 'bonus_mode', 'bonus_fixed_amount', 'bonus_percent'];
      const restaurants = await fetchWithOptionalColumns(
        this.repository, url, key,
        columns => `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=${columns.join(',')}`,
        restaurantColumns,
        restaurantColumns.filter(column => column !== 'id')
      );
      const restaurant = restaurants?.[0];
      if (!restaurant) return jsonResponse(404, { error: 'Restoran tapılmadı.' });
      const cardRestaurantId = restaurant.parent_restaurant_id || restaurant.id;
      let cardRestaurant = restaurant;
      if (restaurant.parent_restaurant_id) {
        const owners = await this.repository.fetch(url, key,
          `restaurants?id=eq.${encodeURIComponent(cardRestaurantId)}&select=stamp_goal,bonus_mode,bonus_fixed_amount,bonus_percent&limit=1`);
        if (!owners?.[0]) throw new Error('Filialın əsas restoran ayarları tapılmadı.');
        cardRestaurant = owners[0];
      }

      stage = 'customer schema lookup';
      const customerColumns = await auth.getCustomerColumns(url, key);
      const { accountColumn, credentialColumns } = auth.resolveAccountLoginColumns(customerColumns);
      const selectColumns = [...new Set([
        'id',
        ...(accountColumn ? [accountColumn] : []),
        ...credentialColumns,
        ...['first_name', 'last_name', 'phone'].filter(column => customerColumns.has(column))
      ])];

      stage = 'customer lookup';
      let customers = [];
      if (phone && customerColumns.has('phone')) {
        const phoneVariants = [...new Set([phone, `+994${phone}`, `0${phone}`])];
        for (const candidate of phoneVariants) {
          const matches = await this.repository.fetch(
            url, key,
            `customers?phone=eq.${encodeQueryValue(candidate)}&select=${selectColumns.join(',')}&limit=20`
          );
          customers.push(...(matches || []));
        }
      } else if (accountName && accountColumn) {
        customers = await this.repository.fetch(
          url, key,
          `customers?${accountColumn}=eq.${encodeQueryValue(accountName)}&select=${selectColumns.join(',')}&limit=20`
        ) || [];
      }

      stage = 'access code verification';
      let customer = null;
      for (const candidate of customers) {
        for (const column of credentialColumns) {
          if (candidate[column] && await auth.verifyAccessCode(accessCode, candidate[column])) {
            customer = candidate;
            break;
          }
        }
        if (customer) break;
      }
      if (!customer) return jsonResponse(401, { error: 'Telefon nömrəsi və ya kod yanlışdır.' });

      stage = 'customer card preparation';
      await new CustomerCardRepository({ repository: this.repository })
        .ensure(url, key, cardRestaurantId, customer.id, legacyToken);

      stage = 'loyalty card lookup';
      const cardColumns = ['id', 'stamps_count', 'reward_unlocked', 'last_stamped_at', 'total_spent', 'bonus_balance', 'bonus_carryover'];
      const cards = await fetchWithOptionalColumns(
        this.repository, url, key,
        columns => `loyalty_cards?restaurant_id=eq.${encodeURIComponent(cardRestaurantId)}&visitor_token=eq.${encodeURIComponent(customer.id)}&select=${columns.join(',')}`,
        cardColumns,
        cardColumns.filter(column => !['id', 'stamps_count', 'total_spent'].includes(column))
      );
      const card = cards?.[0];
      if (!card) throw new Error('Müştəri kartı hazırlana bilmədi.');

      const resolvedAccountName = customer.account_name || customer.username || phone || accountName;
      return jsonResponse(200, {
        customer: {
          id: customer.id,
          account_name: resolvedAccountName,
          first_name: customer.first_name || resolvedAccountName,
          last_name: customer.last_name || '',
          phone: customer.phone || null
        },
        card: normalizeCard(cardRestaurant, card)
      });
    } catch (error) {
      console.error('customer-login error:', {
        stage,
        code: error?.code || null,
        message: error?.message || String(error),
        cause: error?.cause ? {
          name: error.cause.name || null,
          code: error.cause.code || null,
          message: error.cause.message || String(error.cause)
        } : null,
        stack: error?.stack || null
      });
      const unavailable = SCHEMA_ERROR_CODES.has(error?.code) || stage === 'customer schema lookup' ||
        /CUSTOMER_SCHEMA_UNAVAILABLE|customers.*(?:schema|column)|column.*customers|sxemində customers/i.test(String(error?.message || '')) ||
        isServiceConfigurationError(error) || isUpstreamUnavailable(error);
      return jsonResponse(unavailable ? 503 : 500, {
        error: unavailable ? 'Xidmət müvəqqəti əlçatan deyil.' : 'Xidmət müvəqqəti əlçatan deyil.',
        code: error?.code || (isUpstreamUnavailable(error) ? 'SUPABASE_UNAVAILABLE' : 'SERVER_ERROR')
      });
    }
  }
}

const service = new CustomerLoginService();
exports.handler = event => service.execute(event);
exports.handler = secureHandler('customer-login', {
  limit: 8,
  windowSeconds: 300,
  preserveServerErrorResponse: true
}, exports.handler);
exports.Service = CustomerLoginService;
