import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import app from '../app';

const knex = createRequire(import.meta.url)('../db/knex');

let listId;
let itemsPath;

beforeEach(async () => {
  const res = await request(app).post('/api/lists').expect(201);
  listId = res.body.id;
  itemsPath = `/api/lists/${listId}/items`;
});

afterEach(async () => {
  await knex('lists').where({ id: listId }).del();
});

const milk = { name: 'Milk', unit: 'liters', quantity: 2 };
const add = (body) => request(app).post(itemsPath).send(body);

describe('GET /api/units', () => {
  it('returns the ordered Unit codes', async () => {
    const res = await request(app).get('/api/units');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(['units', 'liters', 'milliliters', 'kg', 'grams', 'pack', 'bottles', 'box', 'bag']);
  });
});

describe('POST /api/lists/:key/items', () => {
  it('returns 201 with the full Item and a real id', async () => {
    const res = await add(milk);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(Number), ...milk, in_cart: false });
    expect(res.body.id).toBeGreaterThan(0);
  });

  it('can be found again by the id it returned', async () => {
    const created = (await add(milk)).body;
    const list = (await request(app).get(itemsPath)).body;
    expect(list.find((item) => item.id === created.id)).toEqual(created);
  });

  it('trims the name', async () => {
    const res = await add({ ...milk, name: '  Milk  ' });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Milk');
  });

  it('accepts a 100-character name and the same name twice', async () => {
    expect((await add({ ...milk, name: 'a'.repeat(100) })).status).toBe(201);
    expect((await add(milk)).status).toBe(201);
    expect((await add(milk)).status).toBe(201);
  });

  it.each([
    ['missing name', { unit: 'box', quantity: 1 }],
    ['non-string name', { name: 5, unit: 'box', quantity: 1 }],
    ['empty name', { name: '', unit: 'box', quantity: 1 }],
    ['blank name', { name: '   ', unit: 'box', quantity: 1 }],
    ['101-character name', { name: 'a'.repeat(101), unit: 'box', quantity: 1 }],
  ])('rejects %s with invalid_name', async (label, body) => {
    const res = await add(body);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('invalid_name');
    expect(typeof res.body.error).toBe('string');
  });

  it.each([
    ['missing quantity', undefined],
    ['zero', 0],
    ['negative', -1],
    ['decimal', 1.5],
    ['numeric string', '2'],
    ['null', null],
    ['too large', 3000000000],
  ])('rejects quantity: %s with invalid_quantity', async (label, quantity) => {
    const res = await add({ name: 'Milk', unit: 'box', quantity });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('invalid_quantity');
  });

  it.each([
    ['missing unit', undefined],
    ['unknown unit', 'gallons'],
    ['wrong case', 'Liters'],
    ['non-string', 3],
  ])('rejects %s with invalid_unit', async (label, unit) => {
    const res = await add({ name: 'Milk', unit, quantity: 1 });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('invalid_unit');
  });

  it('rejects an empty request with a validation code', async () => {
    const res = await request(app).post(itemsPath);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('invalid_name');
  });

  it('rejects malformed JSON with invalid_json', async () => {
    const res = await request(app).post(itemsPath).set('Content-Type', 'application/json').send('{"name": ');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('invalid_json');
  });

  it('stores nothing when validation fails', async () => {
    await add({ name: '', unit: 'box', quantity: 1 });
    expect((await request(app).get(itemsPath)).body).toEqual([]);
  });
});

describe('GET /api/lists/:key/items', () => {
  it('returns an empty array for an empty list', async () => {
    const res = await request(app).get(itemsPath);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('returns Items ordered by id', async () => {
    const a = (await add({ ...milk, name: 'A' })).body;
    const b = (await add({ ...milk, name: 'B' })).body;
    const c = (await add({ ...milk, name: 'C' })).body;
    const res = await request(app).get(itemsPath);
    expect(res.body.map((item) => item.id)).toEqual([a.id, b.id, c.id]);
  });
});

describe('PUT /api/lists/:key/items/:id', () => {
  const edit = (id, body) => request(app).put(`${itemsPath}/${id}`).send(body);
  const updated = { name: 'Oat milk', unit: 'bottles', quantity: 3 };

  it('returns 200 with the full updated Item and stores it', async () => {
    const created = (await add(milk)).body;
    const res = await edit(created.id, updated);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: created.id, ...updated, in_cart: false });
    const list = (await request(app).get(itemsPath)).body;
    expect(list).toEqual([res.body]);
  });

  it('leaves in_cart unchanged', async () => {
    const created = (await add(milk)).body;
    await request(app).patch(`${itemsPath}/${created.id}`).send({ in_cart: true });
    const res = await edit(created.id, updated);
    expect(res.status).toBe(200);
    expect(res.body.in_cart).toBe(true);
  });

  it('trims the name and leaves other Items alone', async () => {
    const a = (await add({ ...milk, name: 'A' })).body;
    const b = (await add({ ...milk, name: 'B' })).body;
    const res = await edit(a.id, { ...updated, name: '  Tea  ' });
    expect(res.body.name).toBe('Tea');
    const list = (await request(app).get(itemsPath)).body;
    expect(list.find((item) => item.id === b.id)).toEqual(b);
  });

  it.each([
    ['missing name', { unit: 'box', quantity: 1 }, 'invalid_name'],
    ['blank name', { name: '   ', unit: 'box', quantity: 1 }, 'invalid_name'],
    ['101-character name', { name: 'a'.repeat(101), unit: 'box', quantity: 1 }, 'invalid_name'],
    ['zero quantity', { name: 'Milk', unit: 'box', quantity: 0 }, 'invalid_quantity'],
    ['decimal quantity', { name: 'Milk', unit: 'box', quantity: 1.5 }, 'invalid_quantity'],
    ['string quantity', { name: 'Milk', unit: 'box', quantity: '2' }, 'invalid_quantity'],
    ['too large quantity', { name: 'Milk', unit: 'box', quantity: 3000000000 }, 'invalid_quantity'],
    ['unknown unit', { name: 'Milk', unit: 'gallons', quantity: 1 }, 'invalid_unit'],
    ['missing unit', { name: 'Milk', quantity: 1 }, 'invalid_unit'],
  ])('rejects %s with %s and changes nothing', async (label, body, code) => {
    const created = (await add(milk)).body;
    const res = await edit(created.id, body);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(code);
    expect((await request(app).get(itemsPath)).body).toEqual([created]);
  });

  it('returns 404 not_found for an unknown id', async () => {
    const res = await edit(999999, updated);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('not_found');
  });

  it('returns 404 not_found for a very large id', async () => {
    const res = await edit('99999999999999', updated);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('not_found');
  });

  it.each(['abc', '0', '-1', '1.5', '1abc'])('returns 400 invalid_id for %s', async (id) => {
    const res = await edit(id, updated);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('invalid_id');
  });
});

describe('PATCH /api/lists/:key/items/:id', () => {
  const patch = (id, body) => request(app).patch(`${itemsPath}/${id}`).send(body);
  const ids = async () => (await request(app).get(itemsPath)).body.map((item) => item.id);

  it('sets in_cart to true and back to false, returning the full Item', async () => {
    const created = (await add(milk)).body;
    const ticked = await patch(created.id, { in_cart: true });
    expect(ticked.status).toBe(200);
    expect(ticked.body).toEqual({ ...created, in_cart: true });
    const unticked = await patch(created.id, { in_cart: false });
    expect(unticked.status).toBe(200);
    expect(unticked.body).toEqual({ ...created, in_cart: false });
  });

  it('orders Items not In Cart first, then In Cart, each by id', async () => {
    const a = (await add({ ...milk, name: 'A' })).body;
    const b = (await add({ ...milk, name: 'B' })).body;
    const c = (await add({ ...milk, name: 'C' })).body;
    const d = (await add({ ...milk, name: 'D' })).body;

    await patch(b.id, { in_cart: true });
    expect(await ids()).toEqual([a.id, c.id, d.id, b.id]);
    await patch(a.id, { in_cart: true });
    expect(await ids()).toEqual([c.id, d.id, a.id, b.id]);
    await patch(b.id, { in_cart: false });
    expect(await ids()).toEqual([b.id, c.id, d.id, a.id]);
    await patch(a.id, { in_cart: false });
    expect(await ids()).toEqual([a.id, b.id, c.id, d.id]);
  });

  it.each([
    ['missing', {}],
    ['a string', { in_cart: 'true' }],
    ['a number', { in_cart: 1 }],
    ['null', { in_cart: null }],
  ])('rejects in_cart that is %s with invalid_in_cart and changes nothing', async (label, body) => {
    const created = (await add(milk)).body;
    const res = await patch(created.id, body);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('invalid_in_cart');
    expect((await request(app).get(itemsPath)).body).toEqual([created]);
  });

  it('returns 404 not_found for an unknown id', async () => {
    const res = await patch(999999, { in_cart: true });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('not_found');
  });

  it('returns 404 not_found for a very large id', async () => {
    const res = await patch('99999999999999', { in_cart: true });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('not_found');
  });

  it.each(['abc', '0', '-1', '1.5', '1abc'])('returns 400 invalid_id for %s', async (id) => {
    const res = await patch(id, { in_cart: true });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('invalid_id');
  });
});

describe('DELETE /api/lists/:key/items/:id', () => {
  it('returns 204 and removes only that Item', async () => {
    const a = (await add({ ...milk, name: 'A' })).body;
    const b = (await add({ ...milk, name: 'B' })).body;
    const res = await request(app).delete(`${itemsPath}/${a.id}`);
    expect(res.status).toBe(204);
    const list = (await request(app).get(itemsPath)).body;
    expect(list.map((item) => item.id)).toEqual([b.id]);
  });

  it('returns 404 not_found for an unknown id', async () => {
    const res = await request(app).delete(`${itemsPath}/999999`);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('not_found');
  });

  it('returns 404 not_found for a very large id', async () => {
    const res = await request(app).delete(`${itemsPath}/99999999999999`);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('not_found');
  });

  it.each(['abc', '0', '-1', '1.5', '1abc'])('returns 400 invalid_id for %s', async (id) => {
    const res = await request(app).delete(`${itemsPath}/${id}`);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('invalid_id');
  });
});

describe('DELETE /api/lists/:key/items', () => {
  it('returns 204 and clears the list', async () => {
    await add(milk);
    await add(milk);
    const res = await request(app).delete(itemsPath);
    expect(res.status).toBe(204);
    expect((await request(app).get(itemsPath)).body).toEqual([]);
  });

  it('returns 204 on an already empty list', async () => {
    expect((await request(app).delete(itemsPath)).status).toBe(204);
  });
  describe('with in_cart=true (Clear In Cart)', () => {
    const inCart = async (item) => {
      await request(app).patch(`${itemsPath}/${item.id}`).send({ in_cart: true }).expect(200);
    };

    it('returns 204 and removes only the In Cart Items', async () => {
      const a = (await add(milk)).body;
      const b = (await add({ ...milk, name: 'Bread' })).body;
      await add({ ...milk, name: 'Eggs' });
      await inCart(a);
      await inCart(b);
      const res = await request(app).delete(`${itemsPath}?in_cart=true`);
      expect(res.status).toBe(204);
      const left = (await request(app).get(itemsPath)).body;
      expect(left.map((item) => item.name)).toEqual(['Eggs']);
    });

    it('leaves another list untouched', async () => {
      const otherId = (await request(app).post('/api/lists').expect(201)).body.id;
      try {
        const other = (await request(app).post(`/api/lists/${otherId}/items`).send(milk).expect(201)).body;
        await request(app).patch(`/api/lists/${otherId}/items/${other.id}`).send({ in_cart: true }).expect(200);
        await inCart((await add(milk)).body);
        await request(app).delete(`${itemsPath}?in_cart=true`).expect(204);
        const res = await request(app).get(`/api/lists/${otherId}/items`);
        expect(res.body).toEqual([{ ...other, in_cart: true }]);
      } finally {
        await knex('lists').where({ id: otherId }).del();
      }
    });

    it('returns 204 when no Item is In Cart and keeps the Items', async () => {
      await add(milk);
      expect((await request(app).delete(`${itemsPath}?in_cart=true`)).status).toBe(204);
      expect((await request(app).get(itemsPath)).body).toHaveLength(1);
    });

    it.each(['in_cart=false', 'in_cart=', 'in_cart', 'in_cart=TRUE', 'in_cart=1', 'in_cart=true&in_cart=true'])(
      'returns 400 invalid_in_cart for ?%s and removes nothing',
      async (query) => {
        await inCart((await add(milk)).body);
        const res = await request(app).delete(`${itemsPath}?${query}`);
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('invalid_in_cart');
        expect((await request(app).get(itemsPath)).body).toHaveLength(1);
      },
    );

    it('returns 404 list_not_found for an unknown key', async () => {
      const res = await request(app).delete('/api/lists/abcdefghijklmnopqrstuv/items?in_cart=true');
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('list_not_found');
    });
  });
});
