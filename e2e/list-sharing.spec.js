const { test, expect } = require('./fixtures');

test('copies the current Shopping List link and confirms it when Web Share is unavailable', async ({
  context,
  page,
  shoppingList,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
  await page.goto(`${shoppingList.url}?source=bookmark#items`);

  const share = page.getByRole('button', { name: 'Share', exact: true });
  await page.getByRole('button', { name: 'Add to My List' }).focus();
  await page.keyboard.press('Tab');
  await expect(share).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.getByTestId('message')).toHaveText('List link copied.');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(new URL(shoppingList.url, page.url()).href);
});

for (const canceled of [false, true]) {
  test(`uses Web Share for the Shopping List link${canceled ? ' and keeps cancellation quiet' : ''}`, async ({
    page,
    shoppingList,
  }) => {
    await page.addInitScript((cancel) => {
      Object.defineProperty(navigator, 'share', {
        value: async (data) => {
          window.sharedList = data;
          if (cancel) throw new DOMException('Canceled', 'AbortError');
        },
      });
    }, canceled);
    await page.goto(shoppingList.url);
    await page.getByRole('button', { name: 'Share', exact: true }).click();

    expect(await page.evaluate(() => window.sharedList)).toEqual({ title: 'Shopping List', url: page.url() });
    await expect(page.getByTestId('message')).toBeEmpty();
  });
}

test('offers a manual way to copy the link when the Clipboard API is unavailable', async ({ page, shoppingList }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });
  await page.goto(shoppingList.url);
  await page.getByRole('button', { name: 'Share', exact: true }).click();

  await expect(page.getByTestId('message')).toHaveText('Could not share the list link. Copy it from the address bar.');
});
