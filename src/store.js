import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Atomic JSON-file repository. A single process serializes mutations to avoid lost updates. */
export class OrderStore {
  #file;
  #queue = Promise.resolve();

  constructor(directory = process.env.DATA_DIR || './data') {
    this.#file = path.resolve(directory, 'orders.json');
  }

  async #read() {
    try {
      const value = JSON.parse(await readFile(this.#file, 'utf8'));
      return { orders: value.orders ?? [], idempotency: value.idempotency ?? {} };
    } catch (error) {
      if (error.code === 'ENOENT') return { orders: [], idempotency: {} };
      throw error;
    }
  }

  async #write(data) {
    await mkdir(path.dirname(this.#file), { recursive: true });
    const temporary = `${this.#file}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify(data, null, 2), { mode: 0o600 });
    await rename(temporary, this.#file);
  }

  async #mutate(fn) {
    const operation = this.#queue.then(async () => {
      const data = await this.#read();
      const result = await fn(data);
      await this.#write(data);
      return result;
    });
    this.#queue = operation.catch(() => {});
    return operation;
  }

  async list() { return (await this.#read()).orders; }
  async get(id) { return (await this.#read()).orders.find(order => order.id === id) ?? null; }
  async create(order, idempotencyKey) {
    return this.#mutate(data => {
      const storageKey = idempotencyKey ? `key:${idempotencyKey}` : null;
      if (storageKey && data.idempotency[storageKey]) {
        const previous = data.orders.find(item => item.id === data.idempotency[storageKey]);
        return { order: previous, replayed: true };
      }
      data.orders.push(order);
      if (storageKey) data.idempotency[storageKey] = order.id;
      return { order, replayed: false };
    });
  }
  async update(id, changes) {
    return this.#mutate(data => {
      const index = data.orders.findIndex(order => order.id === id);
      if (index < 0) return null;
      data.orders[index] = { ...data.orders[index], ...changes };
      return data.orders[index];
    });
  }
}
