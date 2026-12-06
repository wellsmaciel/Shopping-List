const { test, expect } = require('./fixtures');

const guideHeading = 'How to use this list';

test('shows three steps on a new list and after Clear List', async ({ page, shoppingList }) => {
  await page.goto(shoppingList.url);
  const heading = page.getByRole('heading', { name: guideHeading });
  await expect(heading).toBeVisible();
  const steps = page.getByRole('region', { name: guideHeading }).getByRole('listitem');
  await expect(steps).toHaveCount(3);
  await expect(steps.last()).toContainText('The link is the list.');
  await expect(steps.last()).toContainText('If you lose the link, you lose the list.');

  await page.getByLabel('Item:').fill('Milk');
  await page.getByLabel('Quantity:').fill('2');
  await page.getByRole('button', { name: 'Add to My List' }).click();
  await expect(page.getByRole('checkbox', { name: 'In cart: Milk' })).toBeVisible();
  await expect(heading).toBeHidden();

  await page.getByRole('button', { name: 'Clear List', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, clear it' }).click();
  await expect(heading).toBeVisible();
});

test('updates the empty guide through polling and keeps a remote-deleted Item draft visible', async ({
  page,
  request,
  shoppingList,
}) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.goto(shoppingList.url);
  const heading = page.getByRole('heading', { name: guideHeading });
  await expect(heading).toBeVisible();

  const response = await request.post(shoppingList.itemsUrl, { data: { name: 'Milk', quantity: 2, unit: 'liters' } });
  expect(response.ok()).toBeTruthy();
  const { id } = await response.json();
  await page.clock.runFor(5000);
  await expect(page.getByRole('checkbox', { name: 'In cart: Milk' })).toBeVisible();
  await expect(heading).toBeHidden();

  await page.getByRole('button', { name: 'Update', exact: true }).click();
  const draft = page.getByLabel('Item name');
  await draft.fill('Oat milk');
  expect((await request.delete(`${shoppingList.itemsUrl}/${id}`)).ok()).toBeTruthy();
  const deletionPoll = page.waitForResponse((response) =>
    response.url().endsWith(shoppingList.itemsUrl) && response.request().method() === 'GET',
  );
  await page.clock.runFor(5000);
  await (await deletionPoll).finished();
  await page.clock.runFor(50);
  await expect(draft).toHaveValue('Oat milk');
  await expect(draft).toBeFocused();
  await expect(heading).toBeHidden();

  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(heading).toBeVisible();
});

test('opens the same guide in a dialog and returns focus after every dismissal', async ({ page, shoppingList }) => {
  await page.goto(shoppingList.url);
  const help = page.getByRole('button', { name: 'Open help' });
  const dialog = page.getByRole('dialog', { name: guideHeading });
  const steps = page.getByRole('region', { name: guideHeading }).getByRole('listitem');
  await expect(steps).toHaveCount(3);
  const inlineSteps = await steps.allTextContents();

  await help.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('listitem')).toHaveText(inlineSteps);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(help).toBeFocused();

  await help.click();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  await expect(help).toBeFocused();

  await help.click();
  const bounds = await dialog.boundingBox();
  await page.mouse.click(bounds.x + 5, bounds.y + 5);
  await expect(dialog).toBeVisible();
  await page.mouse.click(1, 1);
  await expect(dialog).toBeHidden();
  await expect(help).toBeFocused();
});
