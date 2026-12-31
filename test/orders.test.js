import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { createApp } from '../src/app.js';
import { OrderStore } from '../src/store.js';

const payload = { customer: 'Asha Rao', items: [{ product: 'Silk scarf', quantity: 2, price: 49.5 }] };
async function setup(t, limit = 50) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'orders-api-'));
  const server = createServer(createApp({ store: new OrderStore(directory), apiKey: 'test-secret', rateLimitMax: limit }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const request = (route, { method = 'GET', body, key = true, idempotencyKey } = {}) => fetch(`http://127.0.0.1:${server.address().port}${route}`, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(key ? { 'x-api-key': 'test-secret' } : {}), ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await rm(directory, { recursive: true, force: true }); });
  return { request };
}

test('health and order collection are readable without credentials', async t => {
  const { request } = await setup(t);
  assert.equal((await request('/health', { key: false })).status, 200);
  const response = await request('/api/v1/orders', { key: false });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).data, []);
});

test('creates, reads, updates, and cancels an order', async t => {
  const { request } = await setup(t);
  const createdResponse = await request('/api/v1/orders', { method: 'POST', body: payload });
  assert.equal(createdResponse.status, 201);
  const order = (await createdResponse.json()).data;
  assert.equal(order.status, 'pending');
  assert.equal(order.items[0].quantity, 2);
  assert.ok(order.createdAt && order.updatedAt);
  assert.equal((await request(`/api/v1/orders/${order.id}`, { key: false })).status, 200);
  const updated = await request(`/api/v1/orders/${order.id}`, { method: 'PATCH', body: { customer: 'Asha' } });
  assert.equal((await updated.json()).data.customer, 'Asha');
  const cancelled = await request(`/api/v1/orders/${order.id}`, { method: 'DELETE' });
  assert.equal((await cancelled.json()).data.status, 'cancelled');
});

test('protects writes and reports validation errors', async t => {
  const { request } = await setup(t);
  assert.equal((await request('/api/v1/orders', { method: 'POST', body: payload, key: false })).status, 401);
  const invalid = await request('/api/v1/orders', { method: 'POST', body: { customer: '', items: [] } });
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).error.code, 'VALIDATION_ERROR');
});

test('idempotency key returns the same order without duplicates', async t => {
  const { request } = await setup(t);
  const first = await request('/api/v1/orders', { method: 'POST', body: payload, idempotencyKey: 'checkout-123' });
  const second = await request('/api/v1/orders', { method: 'POST', body: payload, idempotencyKey: 'checkout-123' });
  assert.equal(first.status, 201);
  assert.equal(second.status, 200);
  assert.equal((await first.json()).data.id, (await second.json()).data.id);
  assert.equal((await (await request('/api/v1/orders', { key: false })).json()).count, 1);
});

test('prevents invalid state transition and returns 404 for unknown orders', async t => {
  const { request } = await setup(t);
  const response = await request('/api/v1/orders', { method: 'POST', body: { ...payload, status: 'shipped' } });
  const id = (await response.json()).data.id;
  assert.equal((await request(`/api/v1/orders/${id}`, { method: 'DELETE' })).status, 409);
  assert.equal((await request('/api/v1/orders/00000000-0000-4000-8000-000000000000', { key: false })).status, 404);
});

test('rate limits authenticated writes', async t => {
  const { request } = await setup(t, 1);
  assert.equal((await request('/api/v1/orders', { method: 'POST', body: payload })).status, 201);
  const limited = await request('/api/v1/orders', { method: 'POST', body: payload });
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).error.code, 'RATE_LIMITED');
});
