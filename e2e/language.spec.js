const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('./fixtures');

const load = (language) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n', `${language}.json`), 'utf8'));
const en = load('en');
const ga = load('ga');

async function expectIrish(page) {
  await expect(page.locator('html')).toHaveAttribute('lang', 'ga');
  await expect(page.getByRole('heading', { name: ga['app.heading'] })).toBeVisible();
  await expect(page.getByRole('heading', { name: ga['list.heading'] })).toBeVisible();
  await expect(page.getByLabel(ga['form.item'])).toBeVisible();
  await expect(page.getByLabel(ga['form.quantity'])).toBeVisible();
  await expect(page.getByRole('button', { name: ga['button.add'] })).toBeVisible();
  await expect(page.getByRole('button', { name: ga['button.clear'] })).toBeVisible();
  await expect(page.getByRole('button', { name: ga['button.update'] })).toBeVisible();
  await expect(page.getByRole('button', { name: ga['button.delete'] })).toBeVisible();
  await expect(page.getByRole('combobox', { name: ga['lang.label'] })).toHaveValue('ga');
  await expect(page).toHaveTitle(ga['page.title']);
}

test('switches the interface to Irish, keeps Item names, survives reload, and switches back', async ({
  page,
  request,
  shoppingList,
}) => {
  const res = await request.post(shoppingList.itemsUrl, {
    data: { name: 'Milk', quantity: 2, unit: 'liters' },
  });
  expect(res.ok()).toBeTruthy();

  await page.goto(shoppingList.url);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByText('Milk')).toBeVisible();

  await page.getByRole('combobox', { name: en['lang.label'] }).selectOption('ga');
  await expectIrish(page);
  await expect(page.getByText('Milk')).toBeVisible();

  await page.reload();
  await expectIrish(page);
  await expect(page.getByText('Milk')).toBeVisible();

  await page.getByRole('combobox', { name: ga['lang.label'] }).selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { name: en['app.heading'] })).toBeVisible();
  await expect(page.getByRole('button', { name: en['button.add'] })).toBeVisible();
  await expect(page.getByRole('button', { name: en['button.update'] })).toBeVisible();
  await expect(page.getByRole('button', { name: en['button.delete'] })).toBeVisible();
});

for (const { locale, language, title, label } of [
  { locale: 'pt-BR', language: 'pt-BR', title: 'Lista de compras', label: 'Idioma' },
  { locale: 'es-ES', language: 'es', title: 'Lista de compras', label: 'Idioma' },
  { locale: 'fr-FR', language: 'en', title: 'Shopping List', label: 'Language' },
]) {
  test.describe(`browser locale ${locale}`, () => {
    test.use({ locale });

    test(`detects ${language} without saving it as a choice`, async ({ page, shoppingList }) => {
      await page.goto(shoppingList.url);

      const picker = page.getByRole('combobox', { name: label });
      await expect(picker).toBeEnabled();
      await expect(picker).toHaveValue(language);
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      await expect(page).toHaveTitle(title);
      expect(await page.evaluate(() => localStorage.getItem('language'))).toBeNull();
    });
  });
}

test('uses the first supported browser language and lets a saved choice take precedence', async ({
  page,
  shoppingList,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { value: ['fr-FR', 'pt-PT', 'es-ES'] });
  });
  await page.goto(shoppingList.url);
  const picker = page.getByRole('combobox', { name: 'Idioma' });
  await expect(picker).toHaveValue('pt-BR');
  await expect(picker.getByRole('option')).toHaveText(['English', 'Gaeilge', 'Português (Brasil)', 'Español']);

  await picker.selectOption('es');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.getByRole('button', { name: 'Añadir a mi lista' })).toBeVisible();
  await page.reload();
  await expect(picker).toHaveValue('es');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  expect(await page.evaluate(() => localStorage.getItem('language'))).toBe('es');
});

for (const { language, unit, itemLabel, submit, validation } of [
  {
    language: 'pt-BR', unit: 'Gramas', itemLabel: 'Item:', submit: 'Adicionar à minha lista',
    validation: 'Digite um nome com 1 a 100 caracteres.',
  },
  {
    language: 'es', unit: 'Gramos', itemLabel: 'Artículo:', submit: 'Añadir a mi lista',
    validation: 'Escribe un nombre de entre 1 y 100 caracteres.',
  },
]) {
  test(`updates visible Quantities, Units and validation feedback in ${language}`, async ({
    page,
    request,
    shoppingList,
  }) => {
    await request.post(shoppingList.itemsUrl, { data: { name: 'Rice', quantity: 12345, unit: 'grams' } });
    await page.goto(shoppingList.url);
    const item = page.getByRole('listitem').filter({ hasText: 'Rice' });
    await expect(item).toBeVisible();

    await page.getByRole('combobox', { name: 'Language' }).selectOption(language);
    await expect(item).toContainText(`12.345 - ${unit}`, { timeout: 3000 });

    await page.getByLabel(itemLabel).fill('   ');
    await page.getByRole('spinbutton').fill('1');
    await page.getByRole('button', { name: submit }).click();
    await expect(page.getByTestId('message')).toHaveText(validation);
  });
}

test('keeps the most recent language choice when an earlier download finishes later', async ({ page, shoppingList }) => {
  const slowRequest = Promise.withResolvers();
  const releaseSlowRequest = Promise.withResolvers();
  await page.route('**/i18n/ga.json', async (route) => {
    slowRequest.resolve();
    await releaseSlowRequest.promise;
    await route.continue();
  });
  await page.goto(shoppingList.url);

  try {
    const picker = page.getByRole('combobox', { name: 'Language' });
    await picker.selectOption('ga');
    await slowRequest.promise;
    await picker.selectOption('es');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    const slowResponse = page.waitForResponse('**/i18n/ga.json');
    releaseSlowRequest.resolve();
    await (await slowResponse).finished();
    await page.evaluate(() => new Promise(requestAnimationFrame));

    await expect(page.getByRole('combobox', { name: 'Idioma' })).toHaveValue('es');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    expect(await page.evaluate(() => localStorage.getItem('language'))).toBe('es');
  } finally {
    releaseSlowRequest.resolve();
  }
});
