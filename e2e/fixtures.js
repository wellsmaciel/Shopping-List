const base = require('@playwright/test');

// Tests that need a Shopping List start with a new one from the public API.
const test = base.test.extend({
  shoppingList: async ({ request }, use) => {
    const res = await request.post('/api/lists');
    base.expect(res.status()).toBe(201);
    const { id } = await res.json();
    await use({ url: `/l/${id}`, itemsUrl: `/api/lists/${id}/items` });
  },
});

module.exports = { test, expect: base.expect };
