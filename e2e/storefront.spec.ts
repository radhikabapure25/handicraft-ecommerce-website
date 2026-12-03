import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("loads the boutique storefront and catalog search", async ({ page }) => {
  await expect(
    page.getByRole("heading", { name: /handmade gifts/i }),
  ).toBeVisible();
  await expect(page.getByLabel("Search handcrafted gifts")).toHaveAttribute(
    "placeholder",
    'Try "lavender candle"',
  );
  await expect(page.getByRole("button", { name: "lavender candle" })).toBeVisible();
  await expect(page.getByRole("button", { name: "gift for mom" })).toBeVisible();
  const searchInput = page.getByLabel("Search catalog").first();
  await expect(searchInput).toBeVisible();
  await searchInput.fill("ceramic");
  await searchInput.press("Enter");
  await expect(
    page.getByRole("button", { name: /ceramic/i }).first(),
  ).toBeVisible();
});

test("notification dropdown stays open until dismissed", async ({ page }) => {
  const notificationButton = page.getByRole("button", {
    name: /notifications and new product alerts/i,
  });
  await notificationButton.click();
  const dialog = page.getByRole("dialog", {
    name: "New Product and Email Notifications",
  });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await notificationButton.click();
  await expect(dialog).toBeVisible();
  await page.getByRole("heading", { name: /handmade gifts/i }).click();
  await expect(dialog).toBeHidden();
});

test("opens product details and returns to storefront", async ({ page }) => {
  const product = page
    .getByRole("button", { name: /view details for/i })
    .first();
  await expect(product).toBeVisible();
  await product.click();

  await expect(page).toHaveURL(/\/product\//);
  await expect(
    page.getByRole("button", { name: /add to cart/i }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /buy now/i })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Recently Viewed" }),
  ).toBeVisible();

  await page.getByRole("button", { name: /back to shop/i }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { name: "Recently Viewed" }),
  ).toBeVisible();
});

test("opens the shopping cart page and returns to storefront", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: /open shopping bag|shopping cart|cart/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/cart/);
  await expect(
    page.getByRole("heading", { name: /cart|bag|empty/i }).first(),
  ).toBeVisible();

  await page.getByRole("button", { name: /continue shopping/i }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("checkout requires a complete delivery address before continuing", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Add to Bag" }).first().click();
  await page.getByRole("button", { name: "Close shopping bag" }).click();
  await page
    .getByRole("button", { name: /open shopping bag|shopping cart|cart/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/cart/);
  await page.getByRole("button", { name: /proceed to checkout/i }).click();
  await expect(page).toHaveURL(/\/checkout/);

  await page.getByLabel("Recipient Name").fill("Checkout Recipient");
  await page.getByLabel("6-Digit PIN").fill("560001");
  await expect(
    page.getByRole("button", { name: "Continue to order summary" }),
  ).toBeDisabled();
  await page.getByLabel("10-Digit Mobile").fill("9876543210");
  await page.getByLabel("Flat / House / Building No.").fill("12, Sample House");
  await page.getByLabel("Street / Area / Locality").fill("MG Road");
  await page.getByLabel("City").fill("Bengaluru");
  await page.getByLabel("State").fill("Karnataka");
  await expect(
    page.getByRole("button", { name: "Continue to order summary" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Continue to order summary" }).click();
  await expect(page.getByText("Order summary & delivery date")).toBeVisible();
});

test("opens the customer helpline and has no fatal console error", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await page.reload();
  await page
    .getByRole("button", { name: "Open Handicraft Customer Helpline" })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Handicraft Customer Helpline" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close Customer Helpline" }).click();
  expect(consoleErrors).toEqual([]);
});

test("renders a mobile viewport without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await expect(page.getByLabel("Search catalog").first()).toBeVisible();
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
