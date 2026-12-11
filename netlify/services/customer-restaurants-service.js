'use strict';

const { SupabaseRepository } = require('../repositories/supabase-repository');
const { secureHandler } = require('../lib/security');
const { isValidUuid, encodeQueryValue } = require('../lib/request');
const { normalizeCard } = require('../lib/loyalty');

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const RESTAURANT_REQUIRED_FIELDS = ['id', 'slug', 'name'];
const RESTAURANT_OPTIONAL_FIELDS = ['address', 'lat', 'lng', 'about', 'stamp_goal', 'stamp_card_theme', 'reward_text', 'bonus_description', 'bonus_mode', 'bonus_mode_text', 'bonus_fixed_amount', 'bonus_percent', 'phone', 'instagram'];
const RESTAURANT_SUMMARY_FIELDS = ['address', 'lat', 'lng', 'stamp_goal', 'reward_text', 'bonus_mode', 'bonus_mode_text', 'bonus_fixed_amount', 'bonus_percent'];
const CARD_REQUIRED_FIELDS = ['id', 'stamps_count'];
const CARD_OPTIONAL_FIELDS = ['reward_unlocked', 'last_stamped_at', 'total_spent', 'bonus_balance', 'bonus_carryover'];

async function fetchWithOptionalFields(repository, url, key, buildPath, requiredFields, optionalFields) {
  const selected = [...requiredFields, ...optionalFields];
  for (let attempt = 0; attempt <= optionalFields.length; attempt += 1) {
    try {
      return await repository.fetch(url, key, buildPath(selected.join(',')));
    } catch (error) {
      const message = `${error.message || ''} ${error.details || ''}`;
      const missing = message.match(/(?:column\s+|Could not find the ['"])(?:[\w.]+\.)?['"]?([\w]+)['"]?(?:\s+does not exist|['"] column)/i)?.[1];
      if (!['42703', 'PGRST204'].includes(error.code) || !optionalFields.includes(missing) || !selected.includes(missing)) throw error;
      selected.splice(selected.indexOf(missing), 1);
    }
  }
  throw new Error('Optional column fallback limit exceeded.');
}

class CustomerRestaurantsService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async resolveCustomerRestaurants(url, key, customerId) {
    const fetch = (...args) => this.repository.fetch(...args);
    const profiles = await fetch(url, key, `customers?id=eq.${encodeQueryValue(customerId)}&select=id,phone,first_name,last_name&limit=1`);
    const profile = profiles?.[0];
    if (!profile?.phone) return { error: { statusCode: 404, body: { error: 'Hesab tapılmadı.' } } };

    const [linked, cards] = await Promise.all([
      fetch(url, key, `customers?phone=eq.${encodeQueryValue(profile.phone)}&select=id,restaurant_id`),
      fetchWithOptionalFields(this.repository, url, key,
        fields => `loyalty_cards?visitor_token=eq.${encodeQueryValue(customerId)}&select=restaurant_id,${fields}`,
        CARD_REQUIRED_FIELDS,
        CARD_OPTIONAL_FIELDS)
    ]);
    const ids = [...new Set([...(linked || []).map(row => row.restaurant_id), ...(cards || []).map(row => row.restaurant_id)].filter(Boolean))];
    let registeredRestaurants = [];
    if (ids.length) {
      try {
        registeredRestaurants = await fetch(url, key, `restaurants?id=in.(${ids.map(encodeQueryValue).join(',')})&select=id,slug,parent_restaurant_id`);
      } catch (error) {
        if (!['42703', 'PGRST204'].includes(error.code)) throw error;
        registeredRestaurants = await fetch(url, key, `restaurants?id=in.(${ids.map(encodeQueryValue).join(',')})&select=id,slug`);
      }
    }
    const rootsById = new Map((registeredRestaurants || []).map(row => [row.id, row.parent_restaurant_id || row.id]));
    const restaurantIds = [...new Set(ids.map(id => rootsById.get(id) || id))];
    return { profile, ids, restaurantIds, registeredRestaurants, cards: cards || [] };
  }

  async loadOffers(url, key, customerId, restaurantRefs, registeredRestaurants) {
    if (!restaurantRefs.length) return [];
    const fetch = (...args) => this.repository.fetch(...args);
    let messages = [];
    try {
      messages = await fetch(url, key, `campaign_logs?customer_id=eq.${encodeQueryValue(customerId)}&expires_at=gt.${encodeQueryValue(new Date().toISOString())}&select=id,restaurant_id,message,offer_name,offer_type,offer_code,created_at,expires_at&order=created_at.desc&limit=100`);
    } catch (error) {
      if (['42703', 'PGRST204'].includes(error.code)) {
        try {
          messages = await fetch(url, key, `campaign_logs?customer_id=eq.${encodeQueryValue(customerId)}&expires_at=gt.${encodeQueryValue(new Date().toISOString())}&select=id,restaurant_id,message,created_at,expires_at&order=created_at.desc&limit=100`);
        } catch (fallbackError) {
          if (!['42703', '42P01', 'PGRST204', 'PGRST205'].includes(fallbackError.code)) throw fallbackError;
          console.warn('customer-restaurants: campaign messages are unavailable until the campaign schema is applied.', fallbackError.code);
        }
      } else if (['42P01', 'PGRST205'].includes(error.code)) {
        console.warn('customer-restaurants: campaign messages are unavailable until the campaign schema is applied.', error.code);
      } else throw error;
    }
    const namesById = new Map(restaurantRefs.map(row => [row.id, row.name || 'Restoran']));
    for (const row of registeredRestaurants || []) {
      const rootId = row.parent_restaurant_id || row.id;
      const rootName = namesById.get(rootId);
      if (rootName) namesById.set(row.id, rootName);
    }
    return (messages || []).filter(row => row.message && namesById.has(row.restaurant_id)).map(row => ({
      id: row.id,
      restaurant_name: namesById.get(row.restaurant_id),
      message: row.message,
      offer_name: row.offer_name || '',
      offer_type: row.offer_type || '',
      offer_code: row.offer_code || '',
      created_at: row.created_at || null,
      expires_at: row.expires_at || null
    }));
  }

  async execute(event) {
    const customerId = String(event.queryStringParameters?.customerId || '').trim();
    const restaurantId = String(event.queryStringParameters?.restaurantId || '').trim();
    const summaryOnly = event.queryStringParameters?.summary === '1';
    if (!isValidUuid(customerId) || (restaurantId && !isValidUuid(restaurantId))) {
      return { statusCode: 400, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Hesab məlumatı yanlışdır.' }) };
    }
    try {
      const { url, key } = this.repository.getConfig();
      const context = await this.resolveCustomerRestaurants(url, key, customerId);
      if (context.error) return { statusCode: context.error.statusCode, headers: JSON_HEADERS, body: JSON.stringify(context.error.body) };
      const { restaurantIds, registeredRestaurants, cards: customerCards } = context;

      if (restaurantId) {
        if (!restaurantIds.includes(restaurantId)) return { statusCode: 404, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Restoran hesabınızda tapılmadı.' }) };
        const [restaurants, cards] = await Promise.all([
          fetchWithOptionalFields(this.repository, url, key, fields => `restaurants?id=eq.${encodeQueryValue(restaurantId)}&is_active=eq.true&is_paid=eq.true&payment_status=eq.active&select=${fields}&limit=1`, RESTAURANT_REQUIRED_FIELDS, RESTAURANT_OPTIONAL_FIELDS),
          fetchWithOptionalFields(this.repository, url, key, fields => `loyalty_cards?restaurant_id=eq.${encodeQueryValue(restaurantId)}&visitor_token=eq.${encodeQueryValue(customerId)}&select=${fields}&limit=1`, CARD_REQUIRED_FIELDS, CARD_OPTIONAL_FIELDS)
        ]);
        const restaurant = restaurants?.[0];
        if (!restaurant) return { statusCode: 404, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Restoran artıq aktiv deyil.' }) };
        return { statusCode: 200, headers: JSON_HEADERS, body: JSON.stringify({ restaurant, card: normalizeCard(restaurant, cards?.[0] || {}) }) };
      }

      if (summaryOnly) {
        const offersOnly = event.queryStringParameters?.offersOnly === '1';
        const refs = restaurantIds.length
          ? await fetchWithOptionalFields(this.repository, url, key, fields => `restaurants?id=in.(${restaurantIds.map(encodeQueryValue).join(',')})&is_active=eq.true&is_paid=eq.true&payment_status=eq.active&select=${fields}&order=name.asc`, RESTAURANT_REQUIRED_FIELDS, RESTAURANT_SUMMARY_FIELDS)
          : [];
        const offers = offersOnly ? await this.loadOffers(url, key, customerId, refs || [], registeredRestaurants) : undefined;
        if (!offersOnly) {
          const cardsByRestaurant = new Map((customerCards || []).map(card => [card.restaurant_id, card]));
          const restaurantsWithCards = (refs || []).map(restaurant => ({
            ...restaurant,
            card: normalizeCard(restaurant, cardsByRestaurant.get(restaurant.id) || {})
          })).filter(item => item.card.stamps_count > 0);
          return { statusCode: 200, headers: JSON_HEADERS, body: JSON.stringify({ restaurant_refs: restaurantsWithCards, registered_slugs: (registeredRestaurants || []).map(row => row.slug).filter(Boolean) }) };
        }
        const body = offersOnly
          ? { offers, registered_slugs: (registeredRestaurants || []).map(row => row.slug).filter(Boolean) }
          : { restaurant_refs: refs || [], registered_slugs: (registeredRestaurants || []).map(row => row.slug).filter(Boolean) };
        return { statusCode: 200, headers: JSON_HEADERS, body: JSON.stringify(body) };
      }

      const [restaurants, cards] = restaurantIds.length ? await Promise.all([
        fetchWithOptionalFields(this.repository, url, key, fields => `restaurants?id=in.(${restaurantIds.map(encodeQueryValue).join(',')})&is_active=eq.true&is_paid=eq.true&payment_status=eq.active&select=${fields}&order=name.asc`, RESTAURANT_REQUIRED_FIELDS, RESTAURANT_OPTIONAL_FIELDS),
        fetchWithOptionalFields(this.repository, url, key, fields => `loyalty_cards?restaurant_id=in.(${restaurantIds.map(encodeQueryValue).join(',')})&visitor_token=eq.${encodeQueryValue(customerId)}&select=restaurant_id,${fields}`, CARD_REQUIRED_FIELDS, CARD_OPTIONAL_FIELDS)
      ]) : [[], []];
      const cardsByRestaurant = new Map((cards || []).map(card => [card.restaurant_id, card]));
      const result = (restaurants || []).map(restaurant => ({ restaurant, card: normalizeCard(restaurant, cardsByRestaurant.get(restaurant.id) || {}) }));
      const offers = await this.loadOffers(url, key, customerId, (restaurants || []), registeredRestaurants);
      return { statusCode: 200, headers: JSON_HEADERS, body: JSON.stringify({ restaurants: result, offers, registered_slugs: (registeredRestaurants || []).map(row => row.slug).filter(Boolean) }) };
    } catch (error) {
      console.error('customer-restaurants error:', error.code || error.message);
      return { statusCode: 500, headers: JSON_HEADERS, body: JSON.stringify({ error: 'Restoran kartlarını yükləmək mümkün olmadı.' }) };
    }
  }
}

const service = new CustomerRestaurantsService();
exports.handler = secureHandler('customer-restaurants', { methods: ['GET'], limit: 60, windowSeconds: 60 }, event => service.execute(event));
exports.Service = CustomerRestaurantsService;
