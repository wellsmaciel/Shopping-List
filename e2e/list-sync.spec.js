const { test, expect } = require('./fixtures');

async function freezeTime(page) {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
}

test('shares Item additions and In Cart changes between open browsers', async ({ browser, baseURL, page, request, shoppingList }) => {
  await request.post(shoppingList.itemsUrl, { data: { name: 'Bread', quantity: 1, unit: 'pack' } });
  const secondBrowser = await browser.newContext({ baseURL });
  try {
    const secondPage = await secondBrowser.newPage();
    await Promise.all([page.goto(shoppingList.url), secondPage.goto(shoppingList.url)]);
    await expect(secondPage.getByRole('heading', { name: 'My List' })).toBeVisible();

    await page.getByLabel('Item:').fill('Milk');
    await page.getByLabel('Quantity:').fill('2');
    await page.getByLabel('Unit:').selectOption('liters');
    await page.getByRole('button', { name: 'Add to My List' }).click();

    const sharedItem = secondPage.getByRole('checkbox', { name: 'In cart: Milk' });
    await expect(sharedItem).toBeVisible({ timeout: 8000 });

    const bread = secondPage.getByRole('checkbox', { name: 'In cart: Bread' });
    await bread.focus();
    await page.getByRole('checkbox', { name: 'In cart: Bread' }).check();
    await expect(bread).toBeChecked({ timeout: 8000 });
    await expect(secondPage.getByRole('listitem').last()).toContainText('Bread');
    await expect(bread).toBeFocused();
  } finally {
    await secondBrowser.close();
  }
});

test('keeps an inline edit and its selection while showing newly shared Items', async ({ page, request, shoppingList }) => {
  await request.post(shoppingList.itemsUrl, { data: { name: 'Milk', quantity: 2, unit: 'liters' } });
  await page.goto(shoppingList.url);
  await page.getByRole('button', { name: 'Update', exact: true }).click();

  const name = page.getByLabel('Item name');
  await name.fill('Oat milk');
  await name.press('Home');
  await name.press('Shift+End');
  await request.post(shoppingList.itemsUrl, { data: { name: 'Bread', quantity: 1, unit: 'pack' } });

  await expect(page.getByRole('checkbox', { name: 'In cart: Bread' })).toBeVisible({ timeout: 8000 });
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('Oat milk');
  expect(await name.evaluate((input) => [input.selectionStart, input.selectionEnd])).toEqual([0, 8]);

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'In cart: Oat milk' })).toBeVisible();
});

test('stops polling when hidden and refreshes on return even while a write is pending', async ({ page, request, shoppingList }) => {
  await freezeTime(page);
  await page.addInitScript(() => {
    let visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { get: () => visibility });
    window.setVisibility = (state) => {
      visibility = state;
      document.dispatchEvent(new Event('visibilitychange'));
    };
  });
  await page.goto(shoppingList.url);
  await expect(page.getByRole('heading', { name: 'My List' })).toBeVisible();

  const writeStarted = Promise.withResolvers();
  const finishWrite = Promise.withResolvers();
  const itemReads = [];
  await page.route(`**${shoppingList.itemsUrl}`, async (route) => {
    if (route.request().method() === 'POST') {
      writeStarted.resolve();
      await finishWrite.promise;
    } else {
      itemReads.push(route.request());
    }
    await route.continue();
  });

  try {
    await page.getByLabel('Item:').fill('   ');
    await page.getByLabel('Quantity:').fill('1');
    await page.getByRole('button', { name: 'Add to My List' }).click();
    await writeStarted.promise;
    await page.evaluate(() => window.setVisibility('hidden'));
    await request.post(shoppingList.itemsUrl, { data: { name: 'Bread', quantity: 1, unit: 'pack' } });

    await page.clock.runFor(10_000);
    const sharedItem = page.getByRole('checkbox', { name: 'In cart: Bread' });
    await expect(sharedItem).toHaveCount(0);
    expect(itemReads).toHaveLength(0);

    await page.evaluate(() => window.setVisibility('visible'));
    await expect(sharedItem).toBeVisible();
  } finally {
    finishWrite.resolve();
  }
  await expect(page.getByTestId('message')).toHaveText('Enter an item name of 1 to 100 characters.');
});

test('aborts a stalled poll so the next refresh can show shared Items', async ({ page, request, shoppingList }) => {
  await freezeTime(page);
  await page.goto(shoppingList.url);
  await expect(page.getByRole('heading', { name: 'My List' })).toBeVisible();

  const firstRead = Promise.withResolvers();
  const releaseRead = Promise.withResolvers();
  let stall = true;
  await page.route(`**${shoppingList.itemsUrl}`, async (route) => {
    if (stall) {
      stall = false;
      firstRead.resolve(route.request());
      await releaseRead.promise;
      return;
    }
    await route.continue();
  });

  try {
    await page.clock.runFor(5000);
    const stalledRead = await firstRead.promise;
    await request.post(shoppingList.itemsUrl, { data: { name: 'Bread', quantity: 1, unit: 'pack' } });

    const aborted = page.waitForEvent('requestfailed', {
      predicate: (failed) => failed === stalledRead,
      timeout: 3000,
    });
    await page.clock.runFor(10_000);
    expect((await aborted).failure()?.errorText).toBe('net::ERR_ABORTED');

    await page.clock.runFor(5000);
    await expect(page.getByRole('checkbox', { name: 'In cart: Bread' })).toBeVisible();
  } finally {
    releaseRead.resolve();
  }
});

test('shows List not found when a previously open Shopping List disappears', async ({ page, shoppingList }) => {
  await freezeTime(page);
  await page.goto(shoppingList.url);
  await expect(page.getByRole('heading', { name: 'My List' })).toBeVisible();
  await page.route(`**${shoppingList.itemsUrl}`, (route) =>
    route.fulfill({ status: 404, json: { error: 'List not found', code: 'list_not_found' } }),
  );

  await page.clock.runFor(5000);
  await expect(page.getByRole('heading', { name: 'List not found' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Create new list' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add to My List' })).toBeHidden();
});
