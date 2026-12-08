const { SupabaseRepository } = require('../repositories/supabase-repository');
const { CardTransaction } = require('../domain/entities');
const { constantTimeEqual, isBoundedString, isValidRestaurantSlug, parseJsonObject } = require('../lib/request');
const { getSupabaseConfig, getSupabaseErrorMessage, sbFetch } = require('../lib/supabase');
const { secureHandler } = require('../lib/security');

async function loadAll(url, key, resource, query, pageSize = 500, fetcher = sbFetch) {
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await fetcher(url, key, `${resource}?${query}&limit=${pageSize}&offset=${offset}`);
    rows.push(...(page || []));
    if (!page || page.length < pageSize) return rows;
  }
}

function periodStart(date, kind) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  if (kind === 'week') {
    const mondayOffset = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - mondayOffset);
  } else start.setDate(1);
  return start;
}

function stampChange(tx) {
  const action = String(tx.action || '').toLowerCase();
  const type = String(tx.tx_type || '').toLowerCase();
  if (action === 'stamp_removed' || type === 'stamp_removed' || Number(tx.stamp_delta) < 0) return -1;
  if (action === 'stamp_added' || type === 'stamp_added' || Number(tx.stamp_delta) > 0) return 1;
  return 0;
}

function excludeLinkedReversals(transactions) {
  const reversedIds = new Set(
    transactions
      .map(tx => tx.reverses_transaction_id)
      .filter(Boolean)
      .map(String)
  );
  return transactions.filter(tx =>
    !CardTransaction.hasReversalReference(tx) && !(tx.id && reversedIds.has(String(tx.id)))
  );
}

function amountInCents(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

function isBonusRedemption(tx) {
  return String(tx.tx_type || '').toLowerCase() === 'redeem'
    || String(tx.action || '').toLowerCase() === 'redeem';
}

function isStampAddition(tx) {
  const type = String(tx.tx_type || '').toLowerCase();
  const action = String(tx.action || '').toLowerCase();
  return type === 'stamp_added'
    || action === 'stamp_added'
    || ((type === 'stamp' || action === 'stamp') && Number(tx.stamp_delta) >= 0)
    || stampChange(tx) > 0;
}

function deriveMissingBonuses(transactions, cards, restaurant) {
  const activeTransactions = excludeLinkedReversals(transactions);
  const ordered = [...activeTransactions].sort((a, b) => {
    const timeDifference = Date.parse(a.created_at) - Date.parse(b.created_at);
    return timeDifference || String(a.id || '').localeCompare(String(b.id || ''));
  });
  const byCard = new Map();
  for (const tx of ordered) {
    if (!tx.card_id) continue;
    const key = String(tx.card_id);
    if (!byCard.has(key)) byCard.set(key, []);
    byCard.get(key).push(tx);
  }

  const goal = Math.max(1, Math.floor(Number(restaurant.stamp_goal) || 5));
  const mode = String(restaurant.bonus_mode || 'fixed').toLowerCase();
  const percent = Math.max(0, Number(restaurant.bonus_percent) || 0);
  const fixedBonusCents = Math.max(0, amountInCents(restaurant.bonus_fixed_amount));
  const cardsById = new Map(cards.map(card => [String(card.id), card]));
  const stampCounts = new Map();

  for (const [cardId, cardTransactions] of byCard) {
    let count = Math.max(0, Math.min(goal, Number(cardsById.get(cardId)?.stamps_count) || 0));
    for (let index = cardTransactions.length - 1; index >= 0; index -= 1) {
      const tx = cardTransactions[index];
      const change = stampChange(tx);
      if (isBonusRedemption(tx)) count = goal;
      else if (change < 0) count = Math.min(goal, count + 1);
      else if (isStampAddition(tx) && Number(tx.stamp_delta) > 0) count = Math.max(0, count - Number(tx.stamp_delta));
    }
    stampCounts.set(cardId, count);
  }

  for (const tx of ordered) {
    if (isBonusRedemption(tx)) {
      if (tx.card_id) stampCounts.set(String(tx.card_id), 0);
      continue;
    }
    const change = stampChange(tx);
    if (change < 0 && tx.card_id) {
      const cardId = String(tx.card_id);
      stampCounts.set(cardId, Math.max(0, (stampCounts.get(cardId) || 0) - 1));
      continue;
    }
    if (!isStampAddition(tx)) continue;

    const cardId = tx.card_id ? String(tx.card_id) : null;
    const before = cardId ? stampCounts.get(cardId) || 0 : 0;
    const stampDelta = Math.max(0, Number(tx.stamp_delta) || 0);
    const after = Math.min(goal, before + stampDelta);
    tx.reward_earned = Boolean(cardId && stampDelta > 0 && before < goal && after >= goal);
    const recordedBonusCents = amountInCents(tx.bonus_delta);
    let bonusCents = recordedBonusCents > 0 ? recordedBonusCents : 0;

    if (!bonusCents && mode === 'percent') {
      bonusCents = Math.round(amountInCents(tx.bill_amount ?? tx.amount) * percent / 100);
    } else if (!bonusCents && mode === 'fixed' && cardId && before < goal && after >= goal) {
      bonusCents = fixedBonusCents;
    }

    if (bonusCents > 0) tx.bonus_delta = bonusCents / 100;
    if (cardId) stampCounts.set(cardId, after);
  }

  return ordered;
}

function summarize(transactions, start, end) {
  let bonusAwardedCents = 0;
  let bonusRedeemedCents = 0;
  let paidTotalCents = 0;
  let visits = 0;
  let stamps = 0;
  let stampsIssued = 0;
  let bonusAwardCount = 0;
  let bonusRedemptionCount = 0;
  let bonusEarnedCount = 0;
  const customerVisitCounts = new Map();
  for (const tx of excludeLinkedReversals(transactions)) {
    const time = Date.parse(tx.created_at);
    if (!Number.isFinite(time) || time < start.getTime() || time >= end.getTime()) continue;
    const delta = stampChange(tx);
    if (delta) {
      visits += delta;
      paidTotalCents += delta * Math.abs(amountInCents(tx.bill_amount ?? tx.amount));
      if (tx.customer_id) customerVisitCounts.set(tx.customer_id, (customerVisitCounts.get(tx.customer_id) || 0) + delta);
    }
    const stampDelta = Number(tx.stamp_delta);
    stamps += Number.isFinite(stampDelta) ? stampDelta : delta;
    if (Number.isFinite(stampDelta) && stampDelta > 0) stampsIssued += stampDelta;
    if (tx.reward_earned) bonusEarnedCount += 1;
    const bonusCents = amountInCents(tx.bonus_delta);
    if (isBonusRedemption(tx) && bonusCents < 0) {
      bonusRedeemedCents += Math.abs(bonusCents);
      bonusRedemptionCount += 1;
    }
    else if (!isBonusRedemption(tx) && bonusCents > 0) {
      bonusAwardedCents += bonusCents;
      bonusAwardCount += 1;
    }
  }
  const activeCustomers = [...customerVisitCounts.values()].filter(count => count > 0).length;
  const returningCustomers = [...customerVisitCounts.values()].filter(count => count >= 2).length;
  return {
    bonus_awarded: bonusAwardedCents / 100,
    bonus_redeemed: bonusRedeemedCents / 100,
    paid_total: paidTotalCents / 100,
    bonus_award_count: bonusAwardCount,
    bonus_redemption_count: bonusRedemptionCount,
    bonus_earned_count: bonusEarnedCount,
    visits,
    stamps,
    stamps_issued: stampsIssued,
    active_customers: activeCustomers,
    returning_customers: returningCustomers
  };
}

function buildDailyTrend(transactions, now) {
  const end = new Date(now);
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 29);
  const days = Array.from({ length: 30 }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    return { date: date.toISOString().slice(0, 10), bonus_awarded_cents: 0, bonus_redeemed_cents: 0, paid_total_cents: 0, bonus_award_count: 0, bonus_redemption_count: 0, visits: 0 };
  });
  const byDate = new Map(days.map(day => [day.date, day]));
  for (const tx of excludeLinkedReversals(transactions)) {
    const delta = stampChange(tx);
    const date = new Date(tx.created_at);
    if (!Number.isFinite(date.getTime())) continue;
    const day = byDate.get(date.toISOString().slice(0, 10));
    if (!day) continue;
    if (delta) {
      day.visits += delta;
      day.paid_total_cents += delta * Math.abs(amountInCents(tx.bill_amount ?? tx.amount));
    }
    const bonusCents = amountInCents(tx.bonus_delta);
    if (isBonusRedemption(tx) && bonusCents < 0) {
      day.bonus_redeemed_cents += Math.abs(bonusCents);
      day.bonus_redemption_count += 1;
    } else if (!isBonusRedemption(tx) && bonusCents > 0) {
      day.bonus_awarded_cents += bonusCents;
      day.bonus_award_count += 1;
    }
  }
  return days.map(({ bonus_awarded_cents, bonus_redeemed_cents, paid_total_cents, ...day }) => ({
    ...day,
    bonus_awarded: bonus_awarded_cents / 100,
    bonus_redeemed: bonus_redeemed_cents / 100,
    paid_total: paid_total_cents / 100
  }));
}

class AdminReportService {
  constructor({ repository = new SupabaseRepository() } = {}) { this.repository = repository; }

  async execute(event) {
    const getSupabaseConfig = () => this.repository.getConfig();
    const sbFetch = (...args) => this.repository.fetch(...args);
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Yalnız POST sorğularına icazə verilir.' }) };
  try {
    const body = parseJsonObject(event.body);
    const slug = typeof body?.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    const accessCode = typeof body?.accessCode === 'string' ? body.accessCode.trim() : '';
    if (!isValidRestaurantSlug(slug) || !accessCode || !isBoundedString(accessCode, 256)) {
      return { statusCode: 400, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Restoran və admin kodu tələb olunur.' }) };
    }
    const { url, key } = getSupabaseConfig();
    const restaurants = await sbFetch(url, key, `restaurants?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=id,slug,name,parent_restaurant_id,admin_code,bonus_mode,bonus_percent,bonus_fixed_amount,stamp_goal&limit=1`);
    const restaurant = restaurants?.[0];
    if (!restaurant || !constantTimeEqual(String(restaurant.admin_code || '').trim(), accessCode)) {
      return { statusCode: 401, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Admin kodu yanlışdır.' }) };
    }
    const isBranchAdmin = Boolean(restaurant.parent_restaurant_id);
    const rootId = restaurant.parent_restaurant_id || restaurant.id;
    const roots = isBranchAdmin
      ? await sbFetch(url, key, `restaurants?id=eq.${encodeURIComponent(rootId)}&select=id,slug,name,bonus_mode,bonus_percent,bonus_fixed_amount,stamp_goal&limit=1`)
      : [restaurant];
    const root = roots?.[0];
    if (!root) return { statusCode: 404, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Əsas restoran tapılmadı.' }) };
    const branches = await sbFetch(url, key, `restaurants?parent_restaurant_id=eq.${encodeURIComponent(root.id)}&select=id,slug,name,parent_restaurant_id&order=name.asc`);
    const reportRestaurants = [root, ...(branches || [])];
    const requestedScope = typeof body.report_scope === 'string' ? body.report_scope.trim() : '';
    let selectedRestaurants;
    if (isBranchAdmin) {
      if (requestedScope && requestedScope !== restaurant.id) return { statusCode: 403, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Filial admini yalnız öz filialının hesabatına baxa bilər.' }) };
      selectedRestaurants = [restaurant];
    } else if (!requestedScope || requestedScope === 'all') selectedRestaurants = reportRestaurants;
    else {
      selectedRestaurants = reportRestaurants.filter(item => item.id === requestedScope);
      if (!selectedRestaurants.length) return { statusCode: 403, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Bu filial üçün hesabat icazəsi yoxdur.' }) };
    }
    const rootRestaurantId = encodeURIComponent(root.id);
    const transactionRestaurantIds = reportRestaurants.map(item => encodeURIComponent(item.id));
    const [cards, allTransactions] = await Promise.all([
      loadAll(url, key, 'loyalty_cards', `restaurant_id=eq.${rootRestaurantId}&select=id,stamps_count&order=id.asc`, 500, sbFetch),
      loadAll(url, key, 'card_transactions', `restaurant_id=in.(${transactionRestaurantIds.join(',')})&select=id,restaurant_id,card_id,reverses_transaction_id,customer_id,visitor_token,action,tx_type,amount,bill_amount,bonus_delta,stamp_delta,created_at&order=created_at.asc,id.asc`, 500, sbFetch)
    ]);
    const transactionsWithCustomers = allTransactions.map(tx => ({
      ...tx,
      customer_id: tx.customer_id || (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tx.visitor_token || '') ? tx.visitor_token : null)
    }));
    const normalizedTransactions = deriveMissingBonuses(transactionsWithCustomers, cards, root);
    const selectedIds = new Set(selectedRestaurants.map(item => String(item.id)));
    const transactions = normalizedTransactions.filter(tx => selectedIds.has(String(tx.restaurant_id)));
    const now = new Date();
    const weekStart = periodStart(now, 'week');
    const monthStart = periodStart(now, 'month');
    const previousMonthEnd = new Date(monthStart);
    const previousMonthStart = new Date(monthStart);
    previousMonthStart.setMonth(previousMonthStart.getMonth() - 1);
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({
        generated_at: now.toISOString(),
        customer_count: selectedRestaurants.length === reportRestaurants.length || selectedRestaurants[0].id === root.id
          ? cards.length
          : new Set(transactions.map(tx => tx.customer_id).filter(Boolean).map(String)).size,
        bonus_mode: root.bonus_mode || 'fixed',
        report_scope: selectedRestaurants.length === reportRestaurants.length ? 'all' : selectedRestaurants[0].id,
        report_scope_name: selectedRestaurants.length === reportRestaurants.length ? root.name : selectedRestaurants[0].name,
        report_restaurants: (isBranchAdmin ? [restaurant] : reportRestaurants).map(({ id, slug, name, parent_restaurant_id }) => ({ id, slug, name, parent_restaurant_id: parent_restaurant_id || null })),
        daily_trend: buildDailyTrend(transactions, now),
        all_time: summarize(transactions, new Date(0), now),
        weekly: summarize(transactions, weekStart, now),
        monthly: summarize(transactions, monthStart, now),
        previous_month: summarize(transactions, previousMonthStart, previousMonthEnd)
      })
    };
  } catch (error) {
    console.error('admin-report error:', { code: error.code || null, message: error.message || null, details: error.details || null, hint: error.hint || null });
    const schemaText = [error.message, error.details, error.hint].filter(Boolean).join(' ');
    const missingColumn = schemaText.match(/column\s+(?:[\w"]+\.)?[\"]?([\w]+)[\"]?\s+(?:does not exist|of relation)/i)?.[1];
    const message = missingColumn
      ? `Hesabat üçün Supabase-də "${missingColumn}" sütunu tapılmadı.`
      : getSupabaseErrorMessage(error);
    return { statusCode: ['42703', '42P01', 'PGRST204'].includes(error.code) ? 503 : 500, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: message, code: error.code || 'SERVER_ERROR' }) };
  }

  }
}

const service = new AdminReportService();
exports.handler = secureHandler('admin-report', { limit: 20, preserveServerErrorResponse: true }, event => service.execute(event));

exports.Service = AdminReportService;
