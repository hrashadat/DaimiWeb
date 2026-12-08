const { SupabaseRepository } = require('../repositories/supabase-repository');
const { randomUUID } = require('crypto');
const { constantTimeEqual, isBoundedString, isValidRestaurantSlug, parseJsonObject } = require('../lib/request');
const { getSupabaseConfig, getSupabaseErrorMessage, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const OFFER_NAMES = {
  double: '2 qat bonus fürsəti',
  free_item: 'Pulsuz içki / şirniyyat',
  discount: 'Xüsusi endirim'
};

function jsonResponse(statusCode, body) {
  return { statusCode, headers: JSON_HEADERS, body: JSON.stringify(body) };
}

function getTableDefinition(spec, table) {
  const definitions = spec?.definitions || {};
  const schemas = spec?.components?.schemas || {};
  return definitions[table] || definitions[`public.${table}`] || schemas[table] || schemas[`public.${table}`] || null;
}

async function getTableColumns(url, key, table, fetcher = sbFetch) {
  try {
    const spec = await fetcher(url, key, '', { headers: { Accept: 'application/openapi+json' } });
    const definition = getTableDefinition(spec, table);
    const columns = Object.keys(definition?.properties || {});
    return columns.length ? new Set(columns) : null;
  } catch {
    return null;
  }
}

function schemaError(message, code = 'CAMPAIGN_SCHEMA_MISMATCH') {
  const error = new Error(message);
  error.code = code;
  return error;
}

function attachDatabaseOperation(error, table, method, rows) {
  error.databaseOperation = {
    table,
    method,
    columns: [...new Set((rows || []).flatMap(row => Object.keys(row || {})))]
  };
  return error;
}

function makeRows(logicalRows, fieldMap, availableColumns, rejectedColumns = new Set(), omittedFields = new Set()) {
  const skippedOptional = new Set();
  const rows = logicalRows.map(logicalRow => {
    const output = {};
    for (const [field, value] of Object.entries(logicalRow)) {
      if (value === undefined) continue;
      if (omittedFields.has(field)) {
        skippedOptional.add(field);
        continue;
      }
      const options = fieldMap[field];
      let selected = options.columns.find(column => !rejectedColumns.has(column) && (!availableColumns || availableColumns.has(column)));
      if (!selected && options.columns.some(column => rejectedColumns.has(column))) {
        selected = options.columns.find(column => !rejectedColumns.has(column));
      }
      if (!selected) {
        if (options.required) throw schemaError(`Kampaniya cədvəlində vacib “${field}” sütunu tapılmadı. Supabase migration-ını tətbiq edin.`);
        skippedOptional.add(field);
        continue;
      }
      output[selected] = value;
    }
    return output;
  });
  return { rows, skippedOptional };
}

function readMissingColumn(error) {
  const message = String(error?.message || '');
  const match = /Could not find the '([^']+)' column of '([^']+)'/i.exec(message);
  return match ? { column: match[1], table: match[2] } : null;
}

async function insertCompatible(url, key, table, logicalRows, fieldMap, fetcher = sbFetch) {
  const availableColumns = await getTableColumns(url, key, table, fetcher);
  const rejectedColumns = new Set();
  const omittedFields = new Set();
  let skippedOptional = new Set();
  let lastSupabaseError = null;
  let lastAttemptRows = [];
  for (let attempt = 0; attempt < 12; attempt += 1) {
    let mapped;
    try {
      mapped = makeRows(logicalRows, fieldMap, availableColumns, rejectedColumns, omittedFields);
    } catch (mappingError) {
      if (lastSupabaseError) {
        mappingError.code = lastSupabaseError.code;
        mappingError.supabaseError = {
          message: lastSupabaseError.message,
          details: lastSupabaseError.details,
          hint: lastSupabaseError.hint,
          code: lastSupabaseError.code
        };
        mappingError.databaseOperation = attachDatabaseOperation({}, table, 'insert', lastAttemptRows).databaseOperation;
        mappingError.missingColumn = readMissingColumn(lastSupabaseError)?.column || null;
      }
      throw mappingError;
    }
    skippedOptional = new Set([...skippedOptional, ...mapped.skippedOptional]);
    lastAttemptRows = mapped.rows;
    try {
      await fetcher(url, key, table, { method: 'POST', body: JSON.stringify(mapped.rows) });
      return { skippedOptional: [...skippedOptional] };
    } catch (error) {
      const missing = error.code === 'PGRST204' ? readMissingColumn(error) : null;
      if (!missing || missing.table.toLowerCase() !== table.toLowerCase()) {
        throw attachDatabaseOperation(error, table, 'insert', mapped.rows);
      }
      const logicalField = Object.entries(fieldMap).find(([, options]) => options.columns.includes(missing.column))?.[0];
      if (!logicalField) throw attachDatabaseOperation(error, table, 'insert', mapped.rows);
      lastSupabaseError = error;
      rejectedColumns.add(missing.column);
      if (!fieldMap[logicalField].columns.some(column => !rejectedColumns.has(column))) {
        omittedFields.add(logicalField);
      }
    }
  }
  if (lastSupabaseError) throw attachDatabaseOperation(lastSupabaseError, table, 'insert', lastAttemptRows);
  throw schemaError(`“${table}” cədvəlinin sütun sxemi uyğunlaşdırıla bilmədi.`);
}

const boostFieldMap = {
  campaign_id: { columns: ['campaign_id'], required: false },
  restaurant_id: { columns: ['restaurant_id'], required: false },
  customer_id: { columns: ['customer_id'], required: false },
  multiplier: { columns: ['multiplier', 'boost_multiplier'], required: false },
  duration_hours: { columns: ['duration_hours'], required: false },
  starts_at: { columns: ['starts_at', 'starts_on'], required: false },
  expires_at: { columns: ['expires_at', 'ends_at', 'valid_until'], required: false }
};

const logFieldMap = {
  restaurant_id: { columns: ['restaurant_id'], required: false },
  campaign_id: { columns: ['campaign_id'], required: false },
  customer_id: { columns: ['customer_id'], required: false },
  channel: { columns: ['channel'], required: false },
  message: { columns: ['message', 'message_text', 'message_body', 'body', 'text'], required: false },
  status: { columns: ['status'], required: false },
  expires_at: { columns: ['expires_at', 'ends_at', 'valid_until'], required: false },
  offer_type: { columns: ['offer_type'], required: false },
  offer_name: { columns: ['offer_name'], required: false },
  offer_code: { columns: ['offer_code'], required: true }
};

class CreateCampaignService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
  if (event.httpMethod !== 'POST') return jsonResponse(405, { error: 'Yalnız POST sorğularına icazə verilir.' });
  try {
    const body = parseJsonObject(event.body);
    if (!body) return jsonResponse(400, { error: 'Sorğu məlumatı etibarsızdır.' });
    const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    const code = typeof body.accessCode === 'string' ? body.accessCode.trim() : '';
    const hours = Number(body.hours);
    const offerType = typeof body.offer_type === 'string' ? body.offer_type : 'double';
    const offerName = offerType === 'custom'
      ? (typeof body.offer_name === 'string' ? body.offer_name.trim() : '')
      : OFFER_NAMES[offerType];
    const customerIds = Array.isArray(body.customer_ids)
      ? [...new Set(body.customer_ids)].filter(id => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)).slice(0, 500)
      : [];
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const offerCode = typeof body.offer_code === 'string' && /^\d{4}$/.test(body.offer_code) ? body.offer_code : null;
    if (!isValidRestaurantSlug(slug) || !code || !isBoundedString(code, 256) || !Number.isInteger(hours) || hours < 1 || hours > 720 || !customerIds.length || !message || message.length > 2000) {
      return jsonResponse(400, { error: 'Admin kodu, seçilmiş müştərilər, mesaj və 1–720 saat müddət tələb olunur.' });
    }
    if (!offerName || offerName.length > 120) return jsonResponse(400, { error: 'Təklif növünü seçin və özəl təklifə 120 simvoldan qısa ad yazın.' });

    const { url, key } = getSupabaseConfig();
    const restaurants = await sbFetch(url, key, `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=id,parent_restaurant_id,admin_code`);
    const restaurant = restaurants?.[0];
    if (!restaurant || !constantTimeEqual(String(restaurant.admin_code || '').trim(), code)) return jsonResponse(401, { error: 'Admin kodu yanlışdır.' });

    const accountRestaurantId = restaurant.parent_restaurant_id || restaurant.id;
    const ownedCards = await sbFetch(url, key, `loyalty_cards?restaurant_id=eq.${encodeURIComponent(accountRestaurantId)}&visitor_token=in.(${customerIds.join(',')})&select=visitor_token`);
    const ownedIds = new Set((ownedCards || []).map(card => card.visitor_token));
    const validIds = customerIds.filter(id => ownedIds.has(id));
    if (!validIds.length) return jsonResponse(400, { error: 'Seçilmiş müştərilər tapılmadı.' });

    await sbFetch(url, key, 'campaign_logs?select=id&limit=0');
    if (offerType === 'double') await sbFetch(url, key, 'bonus_boosts?select=id&limit=0');
    const campaignId = randomUUID();
    const startsAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + hours * 3600000).toISOString();
    const durationHours = Number.isFinite(hours) && hours > 0 ? hours : 24;
    const warnings = [];
    if (offerType === 'double') {
      const boosts = await insertCompatible(url, key, 'bonus_boosts', validIds.map(customer_id => ({
        campaign_id: campaignId, restaurant_id: restaurant.id, customer_id, multiplier: 2,
        duration_hours: durationHours, starts_at: startsAt, expires_at: expiresAt
      })), boostFieldMap, sbFetch);
      if (boosts.skippedOptional.length) warnings.push('Kampaniya aktivdir; Supabase sxemində olmayan əlavə kampaniya sahələri ötürüldü.');
    }
    const logs = await insertCompatible(url, key, 'campaign_logs', validIds.map(customer_id => ({
      restaurant_id: restaurant.id, campaign_id: campaignId, customer_id, channel: 'manual', message,
      status: 'prepared', expires_at: expiresAt, offer_type: offerType, offer_name: offerName, offer_code: offerCode
      })), logFieldMap, sbFetch);
    if (logs.skippedOptional.length) warnings.push('Kampaniya qeydə alındı, amma bəzi əlavə kampaniya detalları saxlanmadı.');

    return jsonResponse(201, { expires_at: expiresAt, count: validIds.length, campaign_id: campaignId, offer_type: offerType, offer_name: offerName, bonus_boost_active: offerType === 'double', warning: warnings.join(' ') || null });
  } catch (error) {
    console.error('create-campaign error:', { code: error.code || null, message: error.message || null });
    const supabaseError = error.supabaseError || {
      message: error.message || null,
      details: error.details || null,
      hint: error.hint || null,
      code: error.code || null
    };
    const missingColumn = error.missingColumn || readMissingColumn(error)?.column || null;
    const migrationIssue = ['42703', '42P01', 'PGRST204', 'PGRST205', 'CAMPAIGN_SCHEMA_MISMATCH'].includes(error.code);
    const message = error.code === 'PGRST204'
      ? `Supabase PGRST204: ${supabaseError.message || error.message || 'Sütun sxemində yoxdur.'}`
      : migrationIssue
        ? `Kampaniya sxemi problemi: ${error.message || error.code}. Lazım olan migration-ı tətbiq edib PostgREST sxem keşini yeniləyin.`
        : getSupabaseErrorMessage(error);
    return jsonResponse(migrationIssue ? 503 : 500, {
      error: message,
      code: error.code || 'SERVER_ERROR',
      ...(error.code === 'PGRST204' || error.databaseOperation ? {
        supabase: supabaseError,
        details: supabaseError.details || null,
        hint: supabaseError.hint || null,
        operation: error.databaseOperation || null,
        missing_column: missingColumn
      } : {})
    });
  }

  }
}

const service = new CreateCampaignService();
exports.handler = event => service.execute(event);

exports.handler = secureHandler('create-campaign', { limit: 40, windowSeconds: 300, preserveServerErrorResponse: true }, exports.handler);

exports.Service = CreateCampaignService;
