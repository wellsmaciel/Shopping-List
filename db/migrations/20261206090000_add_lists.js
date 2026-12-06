const { generateListKey } = require('../../lib/listKey');

/** @param { import('knex').Knex } knex */
exports.up = async function (knex) {
  await knex.schema.createTable('lists', function (table) {
    table.string('id', 22).primary();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });

  const id = generateListKey();
  await knex('lists').insert({ id });

  // An inline constraint lets SQLite add and drop the column natively.
  const sqlite = knex.client.config.client === 'sqlite3';
  if (sqlite) {
    await knex.raw('ALTER TABLE items ADD COLUMN list_id varchar(22) REFERENCES lists(id) ON DELETE CASCADE');
  } else {
    await knex.schema.alterTable('items', function (table) {
      table.string('list_id', 22).references('id').inTable('lists').onDelete('CASCADE');
    });
  }

  await knex('items').update({ list_id: id });

  // Knex rebuilds the SQLite table to enforce NOT NULL. Preserve the last issued Item ID.
  const sequence = sqlite && (await knex('sqlite_sequence').where({ name: 'items' }).first('seq'));
  await knex.schema.alterTable('items', function (table) {
    table.dropNullable('list_id');
    table.index('list_id');
  });
  if (sequence) {
    await knex('sqlite_sequence').where({ name: 'items' }).update({ seq: sequence.seq });
  }

  console.log(`Existing Items list: /l/${id}`);
};

/** @param { import('knex').Knex } knex */
exports.down = async function (knex) {
  await knex.schema.alterTable('items', function (table) {
    table.dropIndex('list_id');
  });
  if (knex.client.config.client === 'sqlite3') {
    await knex.raw('ALTER TABLE items DROP COLUMN list_id');
  } else {
    await knex.schema.alterTable('items', function (table) {
      table.dropColumn('list_id');
    });
  }
  await knex.schema.dropTable('lists');
};
