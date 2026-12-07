const { test, expect } = require('./fixtures');

const guideName = 'How to use this list';
const installText = 'You can install this app on your phone and open it from the home screen.';
const iosText = 'On iPhone or iPad: tap Share, then Add to Home Screen.';

async function offerInstall(page) {
  return page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    window.installPromptCalls = 0;
    event.prompt = () => { window.installPromptCalls += 1; };
    event.userChoice = new Promise((resolve) => {
      window.dismissInstall = () => resolve({ outcome: 'dismissed' });
    });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
}

test('shows how to install without a button when the browser has no prompt', async ({ page, shoppingList }) => {
  await page.goto(shoppingList.url);
  const guide = page.getByRole('region', { name: guideName });
  const steps = guide.getByRole('listitem');
  await expect(steps).toHaveCount(4);
  await expect(steps.last().getByText(installText, { exact: true })).toBeVisible();
  await expect(guide.getByText(iosText, { exact: true })).toBeHidden();
  await expect(guide.getByRole('button', { name: 'Install', exact: true })).toBeHidden();
});

test('suppresses the automatic prompt and lets either guide offer installation', async ({ page, shoppingList }) => {
  await page.goto(shoppingList.url);
  const install = { name: 'Install', exact: true };
  const inlineButton = page.getByRole('region', { name: guideName }).getByRole('button', install);
  const dialog = page.getByRole('dialog', { name: guideName });
  const dialogButton = dialog.getByRole('button', install);
  const help = page.getByRole('button', { name: 'Open help' });

  expect(await offerInstall(page)).toBe(true);
  await expect(inlineButton).toBeVisible();
  await help.click();
  await expect(dialogButton).toBeVisible();
  await dialogButton.click();
  await expect(dialogButton).toBeVisible();
  await dialogButton.evaluate((button) => button.click());
  expect(await page.evaluate(() => window.installPromptCalls)).toBe(1);

  await page.evaluate(() => window.dismissInstall());
  await expect(dialogButton).toBeHidden();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(inlineButton).toBeHidden();

  expect(await offerInstall(page)).toBe(true);
  await inlineButton.click();
  expect(await page.evaluate(() => window.installPromptCalls)).toBe(1);
  await page.evaluate(() => window.dismissInstall());
  await expect(inlineButton).toBeHidden();
});

test('clears the install offer in both guides after the app is installed', async ({ page, shoppingList }) => {
  await page.goto(shoppingList.url);
  const install = { name: 'Install', exact: true };
  const guide = page.getByRole('region', { name: guideName });
  const dialog = page.getByRole('dialog', { name: guideName });

  await offerInstall(page);
  await expect(guide.getByRole('button', install)).toBeVisible();
  await page.getByRole('button', { name: 'Open help' }).click();
  await expect(dialog.getByRole('button', install)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect(dialog.getByRole('button', install)).toBeHidden();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(guide.getByRole('button', install)).toBeHidden();
});

for (const detection of ['display-mode', 'navigator.standalone']) {
  test(`omits the install step in the installed app (${detection})`, async ({ page, shoppingList }) => {
    await page.addInitScript((detection) => {
      if (detection === 'navigator.standalone') {
        Object.defineProperty(navigator, 'standalone', { value: true });
      } else {
        const matchMedia = window.matchMedia.bind(window);
        window.matchMedia = (query) => query === '(display-mode: standalone)' ? { matches: true } : matchMedia(query);
      }
    }, detection);
    await page.goto(shoppingList.url);
    const guide = page.getByRole('region', { name: guideName });
    await expect(guide.getByRole('listitem')).toHaveCount(3);
    await page.getByRole('button', { name: 'Open help' }).click();
    const dialog = page.getByRole('dialog', { name: guideName });
    await expect(dialog.getByRole('listitem')).toHaveCount(3);
  });
}

test.describe('iPhone', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15' });

  test('shows the Add to Home Screen instructions when no native prompt is available', async ({ page, shoppingList }) => {
    await page.goto(shoppingList.url);
    const guide = page.getByRole('region', { name: guideName });
    const instructions = guide.getByText(iosText, { exact: true });
    await expect(instructions).toBeVisible();
    await expect(guide.getByRole('button', { name: 'Install', exact: true })).toBeHidden();

    await offerInstall(page);
    await expect(guide.getByRole('button', { name: 'Install', exact: true })).toBeVisible();
    await expect(instructions).toBeHidden();
  });
});

test('updates the step and button in both guides when the Interface Language changes', async ({ page, shoppingList }) => {
  await page.goto(shoppingList.url);
  await offerInstall(page);
  await page.getByRole('combobox', { name: 'Language' }).selectOption('pt-BR');

  const guide = page.getByRole('region', { name: 'Como usar esta lista' });
  const localizedText = 'Você pode instalar este app no celular e abri-lo pela tela de início.';
  const localizedInstall = { name: 'Instalar', exact: true };
  await expect(guide.getByText(localizedText, { exact: true })).toBeVisible();
  await expect(guide.getByRole('button', localizedInstall)).toBeVisible();

  await page.getByRole('button', { name: 'Abrir ajuda' }).click();
  const dialog = page.getByRole('dialog', { name: 'Como usar esta lista' });
  await expect(dialog.getByText(localizedText, { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', localizedInstall)).toBeVisible();
});
