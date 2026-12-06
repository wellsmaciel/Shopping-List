const express = require('express');
const knex = require('../db/knex');
const { generateListKey, isListKey } = require('../lib/listKey');
const items = require('./items');

const lists = express.Router();

function listNotFound(res) {
  return res.status(404).json({ error: 'List not found', code: 'list_not_found' });
}

lists.post('/', async function (req, res) {
  const id = generateListKey();
  await knex('lists').insert({ id });
  res.status(201).json({ id });
});

lists.use('/:key', async function (req, res, next) {
  const { key } = req.params;
  if (!isListKey(key)) return listNotFound(res);

  const list = await knex('lists').where({ id: key }).first('id');
  if (!list) return listNotFound(res);

  req.listId = list.id;
  next();
});

// Express decodes the path before calling the List Key middleware.
lists.use(function (err, req, res, next) {
  if (err instanceof URIError) return listNotFound(res);
  next(err);
});

lists.get('/:key', function (req, res) {
  res.status(200).json({ id: req.listId });
});

lists.use('/:key/items', items);

module.exports = lists;
