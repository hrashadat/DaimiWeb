const { createHash } = require('crypto');
const { getSupabaseConfig, sbFetch } = require('./supabase');

const localRateLimitBuckets = new Map();
const MAX_LOCAL_RATE_LIMIT_BUCKETS = 10000;

const SECURITY_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()'
};

function getHeader(event, name) {
  const headers = event.headers || {};
  const key = Object.keys(headers).find(header => header.toLowerCase() === name);
  return key ? String(headers[key] || '') : '';
}

function getAllowedOrigin(event) {
  const origin = getHeader(event, 'origin');
  if (!origin) return '';

  const configuredOrigins = [process.env.FRONTEND_URL, ...(process.env.ALLOWED_ORIGINS || '').split(',')]
    .map(value => String(value || '').trim().replace(/\/$/, ''))
    .filter(Boolean);
  if (configuredOrigins.includes(origin)) return origin;

  try {
    const parsedOrigin = new URL(origin);
    const originHost = parsedOrigin.host.toLowerCase();
    if (['localhost', '127.0.0.1', '[::1]'].includes(parsedOrigin.hostname.toLowerCase())) return origin;
    const requestHost = (
      getHeader(event, 'x-forwarded-host') ||
      getHeader(event, 'host')
    ).split(',')[0].trim().toLowerCase();
    return requestHost && originHost === requestHost ? origin : null;
  } catch {
    return null;
  }
}

function getClientAddress(event) {
  const netlifyAddress = getHeader(event, 'x-nf-client-connection-ip').trim();
  if (netlifyAddress) return netlifyAddress;
  const forwarded = getHeader(event, 'x-forwarded-for').split(',').map(value => value.trim()).filter(Boolean);
  return forwarded.length ? forwarded[forwarded.length - 1] : 'unknown';
}

function consumeLocalRateLimit(name, addressHash, limit, windowSeconds) {
  const now = Date.now();
  const windowMs = Math.max(1, windowSeconds) * 1000;
  const currentBucket = Math.floor(now / windowMs);
  const bucketKey = `${name}:${addressHash}`;
  let bucket = localRateLimitBuckets.get(bucketKey);

  if (!bucket || bucket.expiresAt <= now) {
    bucket = { expiresAt: (currentBucket + 1) * windowMs, count: 0 };
    localRateLimitBuckets.set(bucketKey, bucket);
  }
  bucket.count += 1;

  if (localRateLimitBuckets.size > MAX_LOCAL_RATE_LIMIT_BUCKETS) {
    for (const [key, entry] of localRateLimitBuckets) {
      if (entry.expiresAt <= now) localRateLimitBuckets.delete(key);
    }
    while (localRateLimitBuckets.size > MAX_LOCAL_RATE_LIMIT_BUCKETS) {
      localRateLimitBuckets.delete(localRateLimitBuckets.keys().next().value);
    }
  }

  return bucket.count <= limit;
}

async function consumeRateLimit(event, name, limit, windowSeconds, scope = '') {
  const addressHash = createHash('sha256')
    .update(scope
      ? `${name}:${scope}:${getClientAddress(event)}`
      : `${name}:${getClientAddress(event)}`)
    .digest('hex');
  try {
    const { url, key } = getSupabaseConfig();
    const result = await sbFetch(url, key, 'rpc/consume_public_rate_limit', {
      method: 'POST',
      body: JSON.stringify({
        p_rate_key: addressHash,
        p_limit: limit,
        p_window_seconds: windowSeconds
      })
    });
    if (typeof result !== 'boolean') {
      throw new Error('Rate limit RPC boolean nəticə qaytarmadı.');
    }
    return result;
  } catch (error) {
    console.error(`${name} persistent rate limit unavailable; using local fallback:`, {
      status: error.status || null,
      code: error.code || null,
      message: error.message || 'Naməlum Supabase xətası.',
      details: error.details || null,
      hint: error.hint || null
    });
    return consumeLocalRateLimit(name, addressHash, limit, windowSeconds);
  }
}

function responseHeaders(event, extra = {}) {
  const headers = { ...SECURITY_HEADERS };
  const allowedOrigin = getAllowedOrigin(event);
  if (typeof allowedOrigin === 'string' && allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers.Vary = 'Origin';
  }
  return { ...headers, ...extra };
}

class SecurityService {
  constructor({ rateLimiter = consumeRateLimit } = {}) {
    this.rateLimiter = rateLimiter;
  }

  secureHandler(name, options, handler) {
  const consume = this.rateLimiter;
  const config = {
    limit: 120,
    windowSeconds: 60,
    methods: ['POST'],
    maxBodyBytes: 262144,
    preserveServerErrorResponse: false,
    rateLimitScope: null,
    ...options
  };

  return async event => {
    const method = String(event.httpMethod || '').toUpperCase();
    const origin = getAllowedOrigin(event);
    if (origin === null) {
      return {
        statusCode: 403,
        headers: responseHeaders(event),
        body: JSON.stringify({ error: 'Origin not allowed', code: 'ORIGIN_NOT_ALLOWED' })
      };
    }

    if (method === 'OPTIONS') {
      return {
        statusCode: 204,
        headers: responseHeaders(event, {
          'Access-Control-Allow-Methods': [...config.methods, 'OPTIONS'].join(', '),
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '600'
        }),
        body: ''
      };
    }

    if (!config.methods.includes(method)) {
      return {
        statusCode: 405,
        headers: responseHeaders(event, { Allow: [...config.methods, 'OPTIONS'].join(', ') }),
        body: JSON.stringify({ error: 'Method Not Allowed' })
      };
    }

    const bodySize = Buffer.byteLength(event.body || '', event.isBase64Encoded ? 'base64' : 'utf8');
    if (bodySize > config.maxBodyBytes) {
      return {
        statusCode: 413,
        headers: responseHeaders(event),
        body: JSON.stringify({ error: 'Sorğu məlumatı çox böyükdür.', code: 'REQUEST_TOO_LARGE' })
      };
    }

    let rateLimitAllowed = true;
    try {
      const scope = typeof config.rateLimitScope === 'function'
        ? String(config.rateLimitScope(event) || '')
        : '';
      rateLimitAllowed = await consume(event, name, config.limit, config.windowSeconds, scope);
    } catch (error) {
      console.error(`${name} local rate limit fallback failed; allowing request:`, {
        status: error.status || null,
        code: error.code || null,
        message: error.message || 'Naməlum rate limit xətası.',
        details: error.details || null,
        hint: error.hint || null
      });
    }
    if (!rateLimitAllowed) {
      return {
        statusCode: 429,
        headers: responseHeaders(event, { 'Retry-After': String(config.windowSeconds) }),
        body: JSON.stringify({ error: 'Sorğular çox tez-tez göndərilir. Bir az sonra yenidən cəhd edin.', code: 'RATE_LIMITED' })
      };
    }

    let response;
    try {
      response = await handler(event);
    } catch (error) {
      console.error(`${name} handler error:`, {
        message: error?.message || String(error),
        code: error?.code || null,
        stack: error?.stack || null
      });
      response = {
        statusCode: 500,
        body: JSON.stringify({ error: 'Xidmət müvəqqəti əlçatan deyil.', code: 'SERVER_ERROR' })
      };
    }
    if (response.statusCode >= 500 && !config.preserveServerErrorResponse) {
      response = {
        ...response,
        body: JSON.stringify({ error: 'Xidmət müvəqqəti əlçatan deyil.', code: 'SERVER_ERROR' })
      };
    }
    return {
      ...response,
      headers: responseHeaders(event, response.headers || {})
    };
  };
  }
}

const defaultSecurityService = new SecurityService();
const secureHandler = (...args) => defaultSecurityService.secureHandler(...args);

module.exports = { SecurityService, secureHandler };
