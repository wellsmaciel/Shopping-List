const { randomBytes } = require('node:crypto');

const LIST_KEY_FORMAT = /^[A-Za-z0-9_-]{22}$/;

function generateListKey() {
  return randomBytes(16).toString('base64url');
}

function isListKey(key) {
  return typeof key === 'string' && LIST_KEY_FORMAT.test(key);
}

module.exports = { generateListKey, isListKey };
