import { createRequire } from 'node:module';
import { expect, it, vi } from 'vitest';
import sample from '../db/seeds/items_seed';

const knex = createRequire(import.meta.url)('../db/knex');

it('creates a separate Shopping List for sample Items and preserves existing Items', async () => {
  await knex.transaction(async (trx) => {
    const existingListId = 'c'.repeat(22);
    await trx('lists').insert({ id: existingListId, created_at: new Date('2000-01-01') });
    const existingItem = { name: 'Coffee', unit: 'bag', quantity: 3, list_id: existingListId };
    await trx('items').insert(existingItem);

    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await sample.seed(trx);

      const ownerItems = await trx('items').where({ list_id: existingListId }).select('name', 'unit', 'quantity');
      expect(ownerItems).toEqual([{ name: 'Coffee', unit: 'bag', quantity: 3 }]);

      const [message] = log.mock.calls.at(-1) || [];
      const match = /^Sample Shopping List: \/l\/([A-Za-z0-9_-]{22})$/.exec(message);
      expect(match).not.toBeNull();
      const [, sampleListId] = match;
      expect(sampleListId).not.toBe(existingListId);
      const sampleItems = await trx('items').where({ list_id: sampleListId }).orderBy('id').pluck('name');
      expect(sampleItems).toEqual(['Milk', 'Bread', 'Eggs', 'Rice', 'Bananas']);
    } finally {
      log.mockRestore();
    }

    await trx.rollback();
  });
});
