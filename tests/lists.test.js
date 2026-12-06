import request from 'supertest';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it } from 'vitest';
import app from '../app';

const knex = createRequire(import.meta.url)('../db/knex');
const listIds = [];

async function createList() {
  const res = await request(app).post('/api/lists').expect(201);
  listIds.push(res.body.id);
  return res;
}

afterEach(async () => {
  await knex('lists').whereIn('id', listIds.splice(0)).del();
});

describe('Shopping Lists API', () => {
  it('creates distinct Shopping Lists and resolves their List Keys', async () => {
    const first = await createList();
    const second = await createList();

    expect(first.body).toEqual({ id: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/) });
    expect(second.body.id).not.toBe(first.body.id);
    expect(first.headers['cache-control']).toBe('no-store');
    const fetched = await request(app).get(`/api/lists/${first.body.id}`).expect(200);
    expect(fetched.body).toEqual(first.body);
    expect(fetched.headers['cache-control']).toBe('no-store');
  });

  it.each(['missing', 'A'.repeat(22), '%2F', '%E0%A4%A'])('returns the same response for invalid List Key %s', async (key) => {
    for (const suffix of ['', '/items']) {
      const res = await request(app).get(`/api/lists/${key}${suffix}`).expect(404);
      expect(res.body).toEqual({ error: 'List not found', code: 'list_not_found' });
      expect(res.headers['cache-control']).toBe('no-store');
    }
  });

  it('keeps new Items and all mutations inside their own Shopping List', async () => {
    const first = await createList();
    const second = await createList();
    const firstItems = `/api/lists/${first.body.id}/items`;
    const secondItems = `/api/lists/${second.body.id}/items`;
    const milk = { name: 'Milk', unit: 'liters', quantity: 2 };
    const bread = { name: 'Bread', unit: 'pack', quantity: 1 };

    const addedMilk = (await request(app).post(firstItems).send(milk).expect(201)).body;
    const addedBread = (await request(app).post(secondItems).send(bread).expect(201)).body;
    const wrongItemPath = `${secondItems}/${addedMilk.id}`;

    for (const response of [
      await request(app).put(wrongItemPath).send(bread),
      await request(app).patch(wrongItemPath).send({ in_cart: true }),
      await request(app).delete(wrongItemPath),
    ]) {
      expect(response.status).toBe(404);
      expect(response.body.code).toBe('not_found');
    }

    const firstList = await request(app).get(firstItems).expect(200);
    expect(firstList.headers['cache-control']).toBe('no-store');
    expect(firstList.body).toEqual([addedMilk]);
    expect((await request(app).get(secondItems).expect(200)).body).toEqual([addedBread]);

    await request(app).delete(firstItems).expect(204);
    expect((await request(app).get(firstItems).expect(200)).body).toEqual([]);
    expect((await request(app).get(secondItems).expect(200)).body).toEqual([addedBread]);
  });

  it('removes the old Items API', async () => {
    const res = await request(app).get('/api/items').expect(404);
    expect(res.body.code).toBe('not_found');
  });
});
