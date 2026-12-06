/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.seed = async function (knex) {
  const { id: list_id } = await knex('lists').orderBy('created_at').orderBy('id').first('id');
  const items = [
    { name: 'Milk', unit: 'liters', quantity: 2 },
    { name: 'Bread', unit: 'pack', quantity: 1 },
    { name: 'Eggs', unit: 'box', quantity: 1 },
    { name: 'Rice', unit: 'kg', quantity: 2 },
    { name: 'Bananas', unit: 'units', quantity: 6 },
  ];
  // Replace the initial Shopping List's Items with the sample Items.
  await knex.transaction(async (trx) => {
    await trx('items').where({ list_id }).del();
    await trx('items').insert(items.map((item) => ({ ...item, list_id })));
  });
};
