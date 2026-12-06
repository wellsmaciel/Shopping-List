import { createRequire } from 'node:module';
import { expect, it, vi } from 'vitest';
import migration from '../db/migrations/20261206090000_add_lists';

const knex = createRequire(import.meta.url)('../db/knex');

it('keeps existing Items in the List announced by the migration and restores the old schema on rollback', async () => {
  await knex.transaction(async (trx) => {
    await trx('items').del();
    await migration.down(trx);

    const items = await trx('items')
      .insert([
        { name: 'Milk', unit: 'liters', quantity: 2, in_cart: true },
        { name: 'Bread', unit: 'pack', quantity: 1, in_cart: false },
      ])
      .returning('*');
    const [deleted] = await trx('items').insert({ name: 'Tea', unit: 'box', quantity: 1 }).returning('id');
    await trx('items').where({ id: deleted.id }).del();

    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await migration.up(trx);
      const lists = await trx('lists').select('id');
      expect(lists).toEqual([{ id: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/) }]);
      const [{ id: listId }] = lists;
      expect(log).toHaveBeenCalledWith(`Existing Items list: /l/${listId}`);
      expect(await trx('items').orderBy('id')).toEqual(items.map((item) => ({ ...item, list_id: listId })));
      const [added] = await trx('items')
        .insert({ name: 'Apples', unit: 'bag', quantity: 1, list_id: listId })
        .returning('id');
      expect(added.id).toBeGreaterThan(deleted.id);
      await trx('items').where({ id: added.id }).del();

      await migration.down(trx);
      expect(await trx.schema.hasTable('lists')).toBe(false);
      expect(await trx('items').orderBy('id')).toEqual(items);
    } finally {
      log.mockRestore();
    }

    // Keep the shared test database and its migration history at the latest schema.
    await trx.rollback();
  });
});

it('requires a valid List for every Item and cascades List deletion', async () => {
  await knex.transaction(async (trx) => {
    const item = { name: 'Milk', unit: 'liters', quantity: 2 };
    await expect(trx.transaction((savepoint) => savepoint('items').insert(item))).rejects.toThrow(/not[- ]null/i);
    await expect(trx.transaction((savepoint) => savepoint('items').insert({ ...item, list_id: 'missing' })))
      .rejects.toThrow(/foreign key/i);

    const listId = 'c'.repeat(22);
    await trx('lists').insert({ id: listId });
    await trx('items').insert({ ...item, list_id: listId });
    await trx('lists').where({ id: listId }).del();
    expect(await trx('items').where({ list_id: listId })).toEqual([]);
    await trx.rollback();
  });
});
