const { test, expect } = require('./fixtures');

const undo = (page) => page.getByRole('button', { name: 'Undo', exact: true });
const rows = (page) => page.getByRole('list', { name: 'My List' }).getByRole('listitem');
const rowOf = (page, name) => rows(page).filter({ hasText: name });

async function seed(page, request, shoppingList) {
  const specs = [
    { name: 'Milk', quantity: 2, unit: 'pack', in_cart: true },
    { name: 'Bread', quantity: 1, unit: 'pack', in_cart: false },
    { name: 'Eggs', quantity: 12, unit: 'pack', in_cart: true },
  ];
  for (const { in_cart, ...data } of specs) {
    const res = await request.post(shoppingList.itemsUrl, { data });
    if (in_cart) {
      const { id } = await res.json();
      await request.patch(`${shoppingList.itemsUrl}/${id}`, { data: { in_cart: true } });
    }
  }
  await page.goto(shoppingList.url);
  await expect(rows(page)).toHaveCount(3);
}

async function expectRestored(page, names) {
  await expect(page.getByTestId('message')).toHaveText('Items restored.');
  await expect(rows(page)).toHaveCount(3);
  await expect(undo(page)).toBeHidden();
  for (const name of names) {
    await expect(rowOf(page, name)).toBeVisible();
  }
  await expect(rowOf(page, 'Milk')).toHaveAttribute('data-in-cart', 'true');
  await expect(rowOf(page, 'Eggs')).toHaveAttribute('data-in-cart', 'true');
  await expect(rowOf(page, 'Bread')).toHaveAttribute('data-in-cart', 'false');
  await expect(rowOf(page, 'Milk')).toContainText('2 - ');
  await expect(rowOf(page, 'Eggs')).toContainText('12 - ');
}

test('Undo after Delete brings the Item back with its In Cart state', async ({ page, request, shoppingList }) => {
  await seed(page, request, shoppingList);
  await rowOf(page, 'Milk').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByTestId('message')).toHaveText('Item deleted.');
  await expect(rows(page)).toHaveCount(2);
  await expect(undo(page)).toBeFocused();
  await undo(page).click();
  await expectRestored(page, ['Milk', 'Bread', 'Eggs']);
});

test('Undo after Clear List brings every Item back', async ({ page, request, shoppingList }) => {
  await seed(page, request, shoppingList);
  await page.getByRole('button', { name: 'Clear List', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, clear it', exact: true }).click();
  await expect(page.getByTestId('message')).toHaveText('List cleared.');
  await expect(rows(page)).toHaveCount(0);
  await undo(page).click();
  await expectRestored(page, ['Milk', 'Bread', 'Eggs']);
});

test('Undo after Clear In Cart brings the In Cart Items back', async ({ page, request, shoppingList }) => {
  await seed(page, request, shoppingList);
  await page.getByRole('button', { name: 'Remove In Cart items', exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  await undo(page).click();
  await expectRestored(page, ['Milk', 'Bread', 'Eggs']);
});

test('Undo disappears after 8 seconds', async ({ page, request, shoppingList }) => {
  await page.clock.install();
  await seed(page, request, shoppingList);
  await rowOf(page, 'Milk').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(undo(page)).toBeVisible();
  await page.clock.fastForward(7000);
  await expect(undo(page)).toBeVisible();
  await page.clock.fastForward(1500);
  await expect(undo(page)).toBeHidden();
});

test('Undo disappears at the next write', async ({ page, request, shoppingList }) => {
  await seed(page, request, shoppingList);
  await rowOf(page, 'Milk').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(undo(page)).toBeVisible();
  await rowOf(page, 'Bread').getByRole('checkbox').check();
  await expect(undo(page)).toBeHidden();
});

test('a failed Undo shows the usual error message', async ({ page, request, shoppingList }) => {
  await seed(page, request, shoppingList);
  await rowOf(page, 'Milk').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(undo(page)).toBeVisible();
  await page.route(`**${shoppingList.itemsUrl}`, (route) =>
    route.request().method() === 'POST' ? route.abort() : route.continue());
  await undo(page).click();
  await expect(page.getByTestId('message')).toHaveText('Could not reach the server. Please check your connection.');
});
