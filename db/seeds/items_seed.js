const { generateListKey } = require('../../lib/listKey');

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.seed = async function (knex) {
  const listId = generateListKey();
  const items = [
    { name: 'Milk', unit: 'liters', quantity: 2 },
    { name: 'Bread', unit: 'pack', quantity: 1 },
    { name: 'Eggs', unit: 'box', quantity: 1 },
    { name: 'Rice', unit: 'kg', quantity: 2 },
    { name: 'Bananas', unit: 'units', quantity: 6 },
  ];
  await knex.transaction(async (trx) => {
    await trx('lists').insert({ id: listId });
    await trx('items').insert(items.map((item) => ({ ...item, list_id: listId })));
  });

  console.log(`Sample Shopping List: /l/${listId}`);
};
