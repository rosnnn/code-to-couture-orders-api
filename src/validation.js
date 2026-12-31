const statuses = new Set(['pending', 'paid', 'shipped', 'cancelled']);
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function validateOrder(body, { partial = false } = {}) {
  const errors = [];
  if (!isObject(body)) return { errors: [{ field: 'body', message: 'must be a JSON object' }] };
  const allowed = new Set(['customer', 'items', 'status']);
  for (const key of Object.keys(body)) if (!allowed.has(key)) errors.push({ field: key, message: 'is not allowed' });

  if (!partial || Object.hasOwn(body, 'customer')) {
    if (typeof body.customer !== 'string' || body.customer.trim().length < 1 || body.customer.trim().length > 120) {
      errors.push({ field: 'customer', message: 'must be a non-empty string of at most 120 characters' });
    }
  }
  if (!partial || Object.hasOwn(body, 'items')) {
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 100) {
      errors.push({ field: 'items', message: 'must contain between 1 and 100 line items' });
    } else body.items.forEach((item, index) => {
      const field = `items[${index}]`;
      if (!isObject(item)) { errors.push({ field, message: 'must be an object' }); return; }
      for (const key of Object.keys(item)) if (!['product', 'quantity', 'price'].includes(key)) errors.push({ field: `${field}.${key}`, message: 'is not allowed' });
      if (typeof item.product !== 'string' || !item.product.trim() || item.product.trim().length > 160) errors.push({ field: `${field}.product`, message: 'must be a non-empty string of at most 160 characters' });
      if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 10000) errors.push({ field: `${field}.quantity`, message: 'must be an integer between 1 and 10000' });
      if (typeof item.price !== 'number' || !Number.isFinite(item.price) || item.price < 0 || item.price > 100000000) errors.push({ field: `${field}.price`, message: 'must be a non-negative amount' });
    });
  }
  if (Object.hasOwn(body, 'status') && !statuses.has(body.status)) errors.push({ field: 'status', message: `must be one of: ${[...statuses].join(', ')}` });
  if (partial && Object.keys(body).length === 0) errors.push({ field: 'body', message: 'must contain at least one field to update' });
  return { errors };
}

export const validStatuses = statuses;
