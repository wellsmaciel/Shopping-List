const { test, expect } = require('./fixtures');

async function newList(request) {
  const res = await request.post('/api/lists');
  const { id } = await res.json();
  return { id, url: `/l/${id}` };
}

test('Recent Lists offer the lists opened before and let the user forget them', async ({ page, request }) => {
  const a = await newList(request);
  const b = await newList(request);
  await request.post(`/api/lists/${a.id}/items`, { data: { name: 'Apples', quantity: 2, unit: 'units' } });

  await page.goto(a.url);
  await expect(page.getByRole('heading', { name: 'My List' })).toBeVisible();
  await expect(page.locator('#recent-lists')).toBeHidden();

  await page.goto(b.url);
  await expect(page.getByRole('heading', { name: 'My List' })).toBeVisible();
  const details = page.locator('#recent-lists');
  await expect(details).toBeVisible();
  await details.locator('summary').click();
  const entry = details.locator('li').filter({ hasText: 'Apples' });
  await expect(entry).toHaveCount(1);
  await expect(details.locator('li')).toHaveCount(1);

  await entry.getByRole('link').click();
  await expect(page).toHaveURL(a.url);
  await expect(page.getByRole('heading', { name: 'My List' })).toBeVisible();
  await expect(page.locator('#recent-lists li')).toHaveCount(1);
  await expect(page.locator('#recent-lists li')).toContainText('Empty list');

  await page.goto('/l/AAAAAAAAAAAAAAAAAAAAAA');
  await expect(page.getByRole('heading', { name: 'List not found' })).toBeVisible();
  const missing = page.locator('#recent-not-found li');
  await expect(missing).toHaveCount(2);

  await missing.first().getByRole('button', { name: 'Forget this list' }).click();
  await expect(missing).toHaveCount(1);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('recentLists')));
  expect(stored).toHaveLength(1);
});

test('a missing list is removed from Recent Lists and bad storage does not break the app', async ({ page, shoppingList }) => {
  await page.addInitScript(() => localStorage.setItem('recentLists', '{not json'));
  await page.goto(shoppingList.url);
  await expect(page.getByRole('heading', { name: 'My List' })).toBeVisible();

  const key = 'BBBBBBBBBBBBBBBBBBBBBB';
  await page.evaluate((k) => localStorage.setItem('recentLists', JSON.stringify([{ key: k, openedAt: Date.now(), preview: 'x' }])), key);
  await page.goto(`/l/${key}`);
  await expect(page.getByRole('heading', { name: 'List not found' })).toBeVisible();
  await expect(page.locator('#recent-not-found')).toBeHidden();
});
