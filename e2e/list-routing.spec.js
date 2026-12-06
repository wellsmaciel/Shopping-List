const { test, expect } = require('./fixtures');

const listLocation = /\/l\/[A-Za-z0-9_-]{22}$/;

test('creates a Shopping List from the homepage and remembers it across visits', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(listLocation);
  await expect(page.getByRole('heading', { name: 'My List' })).toBeVisible();
  const listUrl = page.url();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'My List' })).toBeVisible();
  await expect(page).toHaveURL(listUrl);

  await page.goto('/');
  await expect(page).toHaveURL(listUrl);
});

test('keeps the last good List Key through missing links and can create a replacement', async ({ page, shoppingList }) => {
  await page.goto(shoppingList.url);
  await expect(page.getByRole('heading', { name: 'My List' })).toBeVisible();
  const lastList = page.url();

  for (const url of ['/l/AAAAAAAAAAAAAAAAAAAAAA', '/l/%E0%A4%A']) {
    await page.goto(url);
    await expect(page.getByRole('heading', { name: 'List not found' })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Add to My List' })).toBeHidden();
    await page.goto('/');
    await expect(page).toHaveURL(lastList);
  }

  await page.goto('/l/missing');
  const create = page.getByRole('button', { name: 'Create new list' });
  await expect(create).toBeVisible();
  await create.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(listLocation);
  await expect(page).not.toHaveURL(lastList);
  await expect(page.getByRole('heading', { name: 'My List' })).toBeVisible();
});

test('creates and opens a Shopping List when browser storage is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Browser storage is disabled', 'SecurityError');
      },
    });
  });

  await page.goto('/');
  await expect(page).toHaveURL(listLocation);
  await expect(page.getByRole('heading', { name: 'My List' })).toBeVisible();
});

test('can retry opening the homepage after a failed create request', async ({ page }) => {
  await page.route('**/api/lists', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByTestId('message')).toHaveText('Could not reach the server. Please check your connection.');
  await expect(page.getByRole('heading', { name: 'List not found' })).toBeHidden();

  await page.unroute('**/api/lists');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page).toHaveURL(listLocation);
  await expect(page.getByRole('heading', { name: 'My List' })).toBeVisible();
});
