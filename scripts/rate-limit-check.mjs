const baseUrl = process.env.BASE_URL?.replace(/\/$/, '');
const apiKey = process.env.API_KEY;
if (!baseUrl || !apiKey) {
  console.error('Set BASE_URL to the deployed origin and API_KEY to its configured secret.');
  process.exit(2);
}

const count = Number(process.env.REQUEST_COUNT || 40);
const payload = { customer: 'Rate limit demo', items: [{ product: 'Test item', quantity: 1, price: 1 }] };
const responses = await Promise.all(Array.from({ length: count }, (_, index) =>
  fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'idempotency-key': `rate-check-${Date.now()}-${index}` },
    body: JSON.stringify(payload),
  })
));
const outcomes = new Map();
for (const [index, response] of responses.entries()) {
  outcomes.set(response.status, (outcomes.get(response.status) || 0) + 1);
  if (response.status === 429 && !outcomes.has('reported')) {
    const result = await response.json();
    console.log(`RATE LIMITED at request ${index + 1}; retry-after=${response.headers.get('retry-after')}s; code=${result.error.code}`);
    outcomes.set('reported', true);
  }
}
outcomes.delete('reported');
console.log(`Target: ${baseUrl}`);
console.log(`Requests: ${count}`);
console.log(`HTTP status counts: ${JSON.stringify(Object.fromEntries(outcomes))}`);
if (!outcomes.has(429)) {
  console.error('No 429 response observed. Check that the deployed write limit is below REQUEST_COUNT and the same client IP is used.');
  process.exitCode = 1;
}
