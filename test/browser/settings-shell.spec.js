import { expect, test } from './runner.js';
import { homeHeading, homeActionName, installFixture, openHomePortActions, openNavigationPage } from './fixture.js';
import { installRadio } from './radio-fixture.js';

test('the site header sticks while scrolling Home and hides in Settings', async ({ page }) => {
  await installFixture(page);
  await page.setViewportSize({ width: 320, height: 600 });
  await page.goto('/');
  const banner = page.getByRole('banner');
  await page.getByRole('button', { name: '2 m repeater', exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(30);
  await expect.poll(async () => (await banner.boundingBox()).y).toBe(0);
  await openNavigationPage(page, 'Settings');
  const heading = page.getByRole('heading', { name: 'Application Settings', level: 1 });
  await expect(heading).toBeFocused();
  await expect(banner).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Radio connection' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(homeHeading(page)).toBeFocused();
  await expect(banner).toBeVisible();
});

test('Settings hides the docked radio without disconnecting its audio', async ({ page }) => {
  await installRadio(page);
  await page.goto('/');
  const card = await openHomePortActions(page);
  await card.getByRole('menuitem', { name: homeActionName('2 m repeater', 'Connect to') }).press('Enter');
  const dock = page.getByRole('region', { name: 'Radio connection' });
  await expect(dock.getByText(/^Connected to /)).toBeVisible();
  const audio = page.locator('.workspace-radio audio');
  const stream = await audio.evaluateHandle(element => element.srcObject);
  try {
    await openNavigationPage(page, 'Settings');
    await expect(page.getByRole('heading', { name: 'Application Settings', level: 1 })).toBeVisible();
    await expect(page.getByRole('banner')).toHaveCount(0);
    await expect(dock).toHaveCount(0);
    expect(await audio.evaluate((element, source) => source != null && element.srcObject === source, stream)).toBe(true);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(dock.getByText(/^Connected to /)).toBeVisible();

    const settings = page.getByRole('button', { name: homeActionName('2 m repeater', 'Settings for') });
    await settings.click();
    await expect(page.getByRole('heading', { name: 'General Settings', level: 1 })).toBeVisible();
    await expect(page.getByRole('banner')).toHaveCount(0);
    await expect(dock).toHaveCount(0);
    expect(await audio.evaluate((element, source) => source != null && element.srcObject === source, stream)).toBe(true);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(dock.getByText(/^Connected to /)).toBeVisible();
    const disconnect = page.getByRole('button', { name: homeActionName('2 m repeater', 'Disconnect from') });
    await disconnect.press('Enter');
    await expect(dock.getByText(/^Connected to /)).toHaveCount(0);
    await page.unrouteAll({ behavior: 'wait' });
  } finally {
    await stream.dispose();
  }
});

test('Messages is a standalone screen with a Back button', async ({ page }) => {
  await installFixture(page);
  await page.goto('/?view=voice-messaging');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Messages', level: 1 })).toBeVisible();
  await expect(page.getByRole('banner')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Radio connection' })).toHaveCount(0);
  await main.getByRole('button', { name: 'Back', exact: true }).press('Enter');
  await expect(homeHeading(page)).toBeFocused();
  await expect(page.getByRole('banner')).toBeVisible();
});
