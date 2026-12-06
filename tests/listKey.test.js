import { describe, expect, it } from 'vitest';
import { generateListKey, isListKey } from '../lib/listKey';

describe('List Key', () => {
  it('generates distinct base64url keys carrying 16 bytes', () => {
    const first = generateListKey();
    const second = generateListKey();

    expect(first).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(Buffer.from(first, 'base64url')).toHaveLength(16);
    expect(second).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(second).not.toBe(first);
  });

  it('accepts a key of the prescribed format', () => {
    expect(isListKey('AbCdEfGhIjKlMnOpQrS_-0')).toBe(true);
  });

  it.each([undefined, null, 123, '', 'A'.repeat(21), 'A'.repeat(23), `${'A'.repeat(21)}=`])(
    'rejects malformed key %s',
    (key) => {
      expect(isListKey(key)).toBe(false);
    },
  );
});
