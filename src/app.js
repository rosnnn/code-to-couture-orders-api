import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { URL } from 'node:url';
import { validateOrder, validStatuses } from './validation.js';

const json = (res, status, payload, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(payload));
};
const error = (res, status, code, message, details, headers = {}) => json(res, status, { error: { code, message, ...(details ? { details } : {}) } }, headers);
const equalSecret = (actual, expected) => {
  if (!actual || !expected) return false;
  const a = Buffer.from(actual); const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};
const parseBody = req => new Promise((resolve, reject) => {
  let raw = ''; let size = 0; let tooLarge = false;
  req.on('data', chunk => { size += chunk.length; if (size > 1024 * 1024) { tooLarge = true; raw = ''; return; } if (!tooLarge) raw += chunk; });
  req.on('end', () => {
    if (tooLarge) return reject(Object.assign(new Error('Request body exceeds 1 MB'), { status: 413 }));
    if (!raw) return resolve({});
    try { resolve(JSON.parse(raw)); } catch { reject(Object.assign(new Error('Request body must be valid JSON'), { status: 400 })); }
  });
  req.on('error', reject);
});

export function createApp({ store, apiKey = process.env.API_KEY || 'dev-secret-change-me', rateLimitMax = Number(process.env.RATE_LIMIT_MAX || 30), rateLimitWindowMs = Number(process.env.RATE_LIMIT_WINDOW_MS || 60000), now = () => new Date() }) {
  const buckets = new Map();
  const handler = async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const method = req.method || 'GET';
    if (method === 'OPTIONS') { res.writeHead(204, { allow: 'GET,POST,PATCH,DELETE,OPTIONS' }); return res.end(); }
    if (url.pathname === '/health' && method === 'GET') return json(res, 200, { status: 'ok', timestamp: now().toISOString() });
    if (url.pathname === '/api/v1/orders' && method === 'GET') {
      const orders = await store.list();
      const status = url.searchParams.get('status');
      if (status && !validStatuses.has(status)) return error(res, 400, 'VALIDATION_ERROR', 'Invalid status filter', [{ field: 'status', message: 'is not a supported status' }]);
      const filtered = status ? orders.filter(order => order.status === status) : orders;
      return json(res, 200, { data: filtered, count: filtered.length });
    }
    if (url.pathname === '/api/v1/orders' && method === 'POST') {
      const suppliedKey = req.headers['x-api-key'];
      if (!equalSecret(suppliedKey, apiKey)) return error(res, 401, 'UNAUTHORIZED', 'A valid X-API-Key header is required');
      const client = req.socket.remoteAddress || 'unknown';
      const currentTime = now().getTime();
      const bucket = buckets.get(client);
      if (!bucket || currentTime - bucket.startedAt >= rateLimitWindowMs) buckets.set(client, { startedAt: currentTime, count: 1 });
      else bucket.count++;
      const activeBucket = buckets.get(client);
      const remaining = Math.max(0, rateLimitMax - activeBucket.count);
      const rateHeaders = { 'ratelimit-limit': String(rateLimitMax), 'ratelimit-remaining': String(remaining), 'ratelimit-reset': String(Math.ceil((activeBucket.startedAt + rateLimitWindowMs) / 1000)) };
      if (activeBucket.count > rateLimitMax) return error(res, 429, 'RATE_LIMITED', 'Write rate limit exceeded; retry after the current window', undefined, { ...rateHeaders, 'retry-after': String(Math.ceil(rateLimitWindowMs / 1000)) });
      const body = await parseBody(req); const result = validateOrder(body);
      if (result.errors.length) return error(res, 400, 'VALIDATION_ERROR', 'Order payload is invalid', result.errors);
      const timestamp = now().toISOString();
      const order = { id: randomUUID(), customer: body.customer.trim(), items: body.items.map(item => ({ product: item.product.trim(), quantity: item.quantity, price: item.price })), status: body.status ?? 'pending', createdAt: timestamp, updatedAt: timestamp };
      const idempotencyKey = req.headers['idempotency-key'];
      if (Array.isArray(idempotencyKey) || (idempotencyKey && (idempotencyKey.length > 200 || !/^[\w.:-]+$/.test(idempotencyKey)))) return error(res, 400, 'VALIDATION_ERROR', 'Idempotency-Key must be 1-200 letters, numbers, dots, colons, underscores, or hyphens');
      const created = await store.create(order, idempotencyKey);
      return json(res, created.replayed ? 200 : 201, { data: created.order, ...(created.replayed ? { idempotentReplay: true } : {}) }, { ...rateHeaders, location: `/api/v1/orders/${created.order.id}` });
    }
    const match = url.pathname.match(/^\/api\/v1\/orders\/([0-9a-f-]{36})$/i);
    if (!match && url.pathname.startsWith('/api/')) return error(res, 404, 'NOT_FOUND', 'Route not found');
    if (!match) return error(res, 404, 'NOT_FOUND', 'Route not found');
    const id = match[1];
    if (method === 'GET') {
      const order = await store.get(id);
      return order ? json(res, 200, { data: order }) : error(res, 404, 'ORDER_NOT_FOUND', 'Order was not found');
    }
    if (!['POST', 'PATCH', 'DELETE'].includes(method)) return error(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed', undefined, { allow: 'GET,POST,PATCH,DELETE' });
    const suppliedKey = req.headers['x-api-key'];
    if (!equalSecret(suppliedKey, apiKey)) return error(res, 401, 'UNAUTHORIZED', 'A valid X-API-Key header is required');
    const client = req.socket.remoteAddress || 'unknown';
    const currentTime = now().getTime();
    const bucket = buckets.get(client);
    if (!bucket || currentTime - bucket.startedAt >= rateLimitWindowMs) buckets.set(client, { startedAt: currentTime, count: 1 });
    else bucket.count++;
    const activeBucket = buckets.get(client);
    const remaining = Math.max(0, rateLimitMax - activeBucket.count);
    const rateHeaders = { 'ratelimit-limit': String(rateLimitMax), 'ratelimit-remaining': String(remaining), 'ratelimit-reset': String(Math.ceil((activeBucket.startedAt + rateLimitWindowMs) / 1000)) };
    if (activeBucket.count > rateLimitMax) return error(res, 429, 'RATE_LIMITED', 'Write rate limit exceeded; retry after the current window', undefined, { ...rateHeaders, 'retry-after': String(Math.ceil(rateLimitWindowMs / 1000)) });

    const existing = await store.get(id);
    if (!existing) return error(res, 404, 'ORDER_NOT_FOUND', 'Order was not found');
    if (method === 'DELETE') {
      if (existing.status === 'cancelled') return json(res, 200, { data: existing });
      if (existing.status === 'shipped') return error(res, 409, 'ORDER_STATE_CONFLICT', 'A shipped order cannot be cancelled');
      const updated = await store.update(id, { status: 'cancelled', updatedAt: now().toISOString() });
      return json(res, 200, { data: updated }, rateHeaders);
    }
    if (method === 'PATCH') {
      if (existing.status === 'cancelled') return error(res, 409, 'ORDER_STATE_CONFLICT', 'A cancelled order cannot be updated');
      const body = await parseBody(req); const result = validateOrder(body, { partial: true });
      if (result.errors.length) return error(res, 400, 'VALIDATION_ERROR', 'Order update is invalid', result.errors);
      if (existing.status === 'shipped' && (body.status !== undefined && body.status !== 'shipped' || body.items || body.customer)) return error(res, 409, 'ORDER_STATE_CONFLICT', 'A shipped order cannot be changed');
      if (existing.status === 'paid' && body.status === 'pending') return error(res, 409, 'ORDER_STATE_CONFLICT', 'A paid order cannot return to pending');
      const changes = { updatedAt: now().toISOString() };
      if (body.customer !== undefined) changes.customer = body.customer.trim();
      if (body.items !== undefined) changes.items = body.items.map(item => ({ ...item, product: item.product.trim() }));
      if (body.status !== undefined) changes.status = body.status;
      return json(res, 200, { data: await store.update(id, changes) }, rateHeaders);
    }
    return error(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed');
  };
  return async (req, res) => {
    try { await handler(req, res); }
    catch (cause) {
      if (res.headersSent) return res.destroy(cause);
      if (cause.status) return error(res, cause.status, cause.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_JSON', cause.message);
      console.error('Unhandled request error', cause);
      return error(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
    }
  };
}
