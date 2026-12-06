import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { UNITS } = createRequire(import.meta.url)('../lib/units');

// Every `code` the API can put in an error body (plus one for network failures).
const ERROR_CODES = [
  'invalid_name', 'invalid_quantity', 'invalid_unit', 'invalid_id', 'invalid_in_cart',
  'invalid_json', 'not_found', 'list_not_found', 'server_error',
];

const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8');

// Every language file in public/i18n, so a new language is checked as soon as it exists.
const languages = readdirSync(new URL('../public/i18n/', import.meta.url))
  .filter((file) => file.endsWith('.json'))
  .map((file) => file.replace(/\.json$/, ''));
const dictionaries = Object.fromEntries(languages.map((language) => [language, JSON.parse(read(`i18n/${language}.json`))]));

// Keys the page and scripts ask for: data-i18n="key", data-i18n-attr="attr:key;attr:key",
// and quoted literals like 'success.added' passed to i18n.t.
function usedKeys() {
  const html = read('index.html');
  const scripts = read('main.js') + read('i18n.js');
  const keys = new Set();
  for (const [, key] of html.matchAll(/data-i18n="([^"]+)"/g)) keys.add(key);
  for (const [, pairs] of html.matchAll(/data-i18n-attr="([^"]+)"/g)) {
    for (const pair of pairs.split(';')) keys.add(pair.split(':')[1]);
  }
  for (const [, key] of scripts.matchAll(/['"`]([a-z]+\.[a-zA-Z_]+)['"`]/g)) keys.add(key);
  return [...keys];
}

describe('Interface Language files', () => {
  const en = dictionaries.en;

  it('include English, Irish, Brazilian Portuguese and Spanish', () => {
    expect(languages).toEqual(expect.arrayContaining(['en', 'ga', 'pt-BR', 'es']));
  });

  it.each(languages)('%s has the same key set as English', (language) => {
    expect(Object.keys(dictionaries[language]).sort()).toEqual(Object.keys(en).sort());
  });

  it.each(languages)('%s has no empty values', (language) => {
    for (const [key, value] of Object.entries(dictionaries[language])) {
      expect(typeof value, key).toBe('string');
      expect(value.trim(), key).not.toBe('');
    }
  });

  it.each(languages)('%s has a label for every Unit code', (language) => {
    for (const code of UNITS) {
      expect(dictionaries[language], `unit.${code}`).toHaveProperty(`unit.${code}`);
    }
  });

  it.each(languages)('%s has a message for every error code and for network failures', (language) => {
    for (const code of [...ERROR_CODES, 'network']) {
      expect(dictionaries[language], `error.${code}`).toHaveProperty(`error.${code}`);
    }
  });

  it('cover every key the page and scripts use', () => {
    const keys = usedKeys();
    expect(keys.length).toBeGreaterThan(20);
    for (const key of keys) {
      expect(en, key).toHaveProperty([key]);
    }
  });
});
