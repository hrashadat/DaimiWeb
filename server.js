require('dotenv').config();

const cors = require('cors');
const express = require('express');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const FUNCTIONS_DIR = path.join(ROOT, 'netlify', 'functions');
const app = express();
const configuredOrigins = [process.env.FRONTEND_URL, ...(process.env.ALLOWED_ORIGINS || '').split(',')]
  .map(value => String(value || '').trim().replace(/\/$/, ''))
  .filter(Boolean);

function isAllowedOrigin(origin) {
  if (!origin || origin === 'null') return true;
  if (configuredOrigins.includes(origin)) return true;
  try {
    const { hostname } = new URL(origin);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  } catch {
    return false;
  }
}

app.disable('x-powered-by');
app.use(cors({
  origin(origin, callback) {
    callback(null, isAllowedOrigin(origin) ? origin || true : false);
  },
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type'],
  maxAge: 86400
}));
app.use(express.json({ limit: '256kb', type: ['application/json', 'application/*+json'] }));
app.use(express.text({ limit: '256kb', type: ['text/*', 'application/x-www-form-urlencoded'] }));

app.get('/health', (_req, res) => res.status(200).type('text/plain').send('OK'));

const functionHandlers = new Map();
for (const fileName of fs.readdirSync(FUNCTIONS_DIR).filter(name => name.endsWith('.js')).sort()) {
  const name = path.basename(fileName, '.js');
  const loaded = require(path.join(FUNCTIONS_DIR, fileName));
  if (typeof loaded.handler === 'function') functionHandlers.set(name, loaded.handler);
}

function getFunctionName(req) {
  const match = req.path.match(/^\/(?:api|\.netlify\/functions)\/([a-z0-9-]+)\/?$/i);
  return match ? match[1] : '';
}

async function invokeFunction(req, res, next) {
  const name = getFunctionName(req);
  const handler = functionHandlers.get(name);
  if (!handler) return next();

  const queryStringParameters = {};
  for (const [key, value] of new URLSearchParams(req.originalUrl.split('?')[1] || '')) {
    queryStringParameters[key] = queryStringParameters[key] === undefined
      ? value
      : `${queryStringParameters[key]},${value}`;
  }

  const body = req.body === undefined
    ? null
    : (typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
  const event = {
    httpMethod: req.method,
    headers: { ...req.headers },
    queryStringParameters,
    body,
    path: `/.netlify/functions/${name}`,
    rawUrl: `${req.protocol}://${req.get('host')}${req.originalUrl}`,
    rawQuery: req.originalUrl.split('?')[1] || '',
    isBase64Encoded: false
  };
  const context = {
    callbackWaitsForEmptyEventLoop: false,
    functionName: name,
    awsRequestId: req.get('x-request-id') || req.get('x-nf-request-id') || '',
    requestId: req.get('x-request-id') || req.get('x-nf-request-id') || '',
    identity: null,
    clientContext: null
  };

  try {
    const result = await handler(event, context);
    if (!result || typeof result !== 'object') {
      return res.status(502).json({ error: 'Function düzgün cavab qaytarmadı.' });
    }
    const statusCode = Number.isInteger(result.statusCode) ? result.statusCode : 200;
    for (const [key, value] of Object.entries(result.headers || {})) {
      if (value !== undefined && value !== null) res.set(key, String(value));
    }
    if (result.isBase64Encoded && typeof result.body === 'string') {
      return res.status(statusCode).send(Buffer.from(result.body, 'base64'));
    }
    const responseBody = result.body == null
      ? ''
      : (typeof result.body === 'string' ? result.body : JSON.stringify(result.body));
    return res.status(statusCode).send(responseBody);
  } catch (error) {
    return next(error);
  }
}

app.all(['/api/:name', '/.netlify/functions/:name'], invokeFunction);

// Keep backend and project configuration files private while serving the static app.
app.use((req, res, next) => {
  const pathname = decodeURIComponent(req.path);
  if (
    /^\/(?:netlify|supabase|tests|node_modules|\.git|\.netlify|\.codex-build|output)(?:\/|$)/i.test(pathname) ||
    /^\/(?:server\.js|netlify\.toml|package(?:-lock)?\.json|\.gitignore|skills-lock\.json)$/i.test(pathname)
  ) return res.sendStatus(404);
  return next();
});
app.use(express.static(ROOT, { dotfiles: 'deny', index: 'index.html', fallthrough: true }));

app.use((_req, res) => res.status(404).json({ error: 'Tapılmadı.' }));
app.use((error, _req, res, _next) => {
  console.error('Server request error:', error);
  if (res.headersSent) return;
  return res.status(500).json({ error: 'Daxili server xətası.' });
});

const port = Number(process.env.PORT) || 3000;
if (require.main === module) {
  app.listen(port, '0.0.0.0', () => console.log(`Daimi server ${port} portunda işləyir.`));
}

module.exports = app;
