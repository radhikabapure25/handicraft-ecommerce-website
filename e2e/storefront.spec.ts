import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('loads the boutique storefront and catalog search', async ({ page }) => {
  await expect(page.getByRole('heading', { name: /handmade gifts/i })).toBeVisible();
  await expect(page.getByLabel('Search catalog')).toBeVisible();
  await page.getByLabel('Search catalog').fill('ceramic');
  await expect(page.getByText(/ceramic/i).first()).toBeVisible();
});

test('opens product details and then closes them', async ({ page }) => {
  const product = page.getByRole('button', { name: /view details for/i }).first();
  await expect(product).toBeVisible();
  await product.click();
  await expect(page.getByRole('button', { name: 'Close product details' })).toBeVisible();
  await page.getByRole('button', { name: 'Close product details' }).click();
});

test('opens and closes the shopping bag', async ({ page }) => {
  await page.getByRole('button', { name: /open shopping bag/i }).click();
  await expect(page.getByRole('dialog', { name: 'Shopping Bag and Checkout' })).toBeVisible();
  await page.getByRole('button', { name: 'Close shopping bag' }).click();
});

test('opens the customer helpline and has no fatal console error', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await page.reload();
  await page.getByRole('button', { name: 'Open Handicraft Customer Helpline' }).click();
  await expect(page.getByRole('dialog', { name: 'Handicraft Customer Helpline' })).toBeVisible();
  await page.getByRole('button', { name: 'Close Customer Helpline' }).click();
  expect(consoleErrors).toEqual([]);
});

test('renders a mobile viewport without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await expect(page.getByLabel('Search catalog')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
