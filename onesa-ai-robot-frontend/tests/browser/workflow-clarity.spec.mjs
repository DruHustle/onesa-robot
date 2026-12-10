import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { cleanupOperatorSession } from "./session-cleanup.mjs";

// Synthetic operator only. These checks cover what an operator sees when a
// control is unavailable, how long an approval stays open, why a run ended,
// and which reading needs review. They never weaken a safety gate.
const password =
  process.env.ROBOT_TEST_PASSWORD || "browser-test-operator-only";
const wcag = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
test.afterEach(async ({ page, baseURL }) => {
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await cleanupOperatorSession(page, baseURL);
});
async function signInStopped(page) {
  await page.goto("/console");
  await page
    .locator("#name")
    .fill(process.env.ROBOT_TEST_OPERATOR || "operator");
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("#operator")).toBeVisible({ timeout: 30000 });
  await page.locator("#stop").click();
  await expect(page.locator("#reset-form")).toBeVisible();
}
async function reset(page) {
  await page.locator("#reset-password").fill(password);
  await page.locator("#reset-submit").click();
  await expect(page.locator("#mission-submit")).toBeEnabled();
}

for (const colorScheme of ["light", "dark"])
  test(`unknown pages show the Robot 404 page (${colorScheme})`, async ({
    page,
  }) => {
    let privateRequests = 0;
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/v1/"))
        privateRequests++;
    });
    await page.emulateMedia({ colorScheme });
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const response = await page.goto("/no-such-robot-page");
      expect(response.status()).toBe(404);
      await expect(page).toHaveTitle("Page not found | Onesa Robot");
      await expect(page.locator("main h1")).toHaveText(
        "We can’t find that page.",
      );
      await expect(page.locator("script[src], script")).toHaveCount(0);
      await expect(
        page.getByRole("link", { name: "Go to Onesa Robot", exact: true }),
      ).toHaveAttribute("href", "/");
      await expect(
        page.getByRole("link", {
          name: "Open the operator console",
          exact: true,
        }),
      ).toHaveAttribute("href", "/console");
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      const axe = await new AxeBuilder({ page }).withTags(wcag).analyze();
      expect(axe.violations).toEqual([]);
    }
    expect(privateRequests).toBe(0);
  });

test("a stopped simulator explains why planning is unavailable", async ({
  page,
}) => {
  await signInStopped(page);
  await expect(page.locator("#reset-help")).toContainText(
    "starts stopped for safety",
  );
  await expect(page.locator("#mission-submit")).toBeDisabled();
  await expect(page.locator("#mission-blocked")).toBeVisible();
  await expect(page.locator("#mission-blocked")).toHaveText(
    "The simulator is stopped. Reset the stop above to plan an inspection.",
  );
  await expect(page.locator("#mission-submit")).toHaveAttribute(
    "aria-describedby",
    "mission-blocked",
  );
  // Live status and Stop share the sticky bar; Sign out is a secondary action.
  await expect(page.locator(".toolbar #next-step")).toContainText("Stopped");
  await expect(page.locator("#logout")).toHaveClass(/secondary/);
  await reset(page);
  await expect(page.locator("#mission-blocked")).toBeHidden();
  const axe = await new AxeBuilder({ page }).withTags(wcag).analyze();
  expect(axe.violations).toEqual([]);
});

test("the approval window counts down and an expired plan says nothing ran", async ({
  page,
}) => {
  test.setTimeout(90000);
  await signInStopped(page);
  await reset(page);
  await page.locator("#mission-submit").click();
  await expect(page.locator("#mission-approval")).toBeVisible();
  await expect(page.locator("#mission-approval-timer")).toHaveText(
    /^Approval window: (1[0-5]|[1-9]) s left$/,
  );
  await expect(page.locator("#mission-approval-progress")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  const mutations = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && !request.url().endsWith("/heartbeat"))
      mutations.push(new URL(request.url()).pathname);
  });
  await expect(page.locator("#mission-outcome")).toHaveText(
    "Interrupted · not completed",
    { timeout: 30000 },
  );
  await expect(page.locator("#mission-pending")).toContainText(
    "approval window closed before approval, so nothing ran",
  );
  await expect(page.locator("#mission-pending")).not.toContainText("Reset");
  // Expiry is enforced by the server; the page sends no command for it.
  expect(mutations).toEqual([]);
  await expect(page.locator("#mission-submit")).toBeEnabled();
});

test("a device clock far ahead of the server still shows the open window", async ({
  page,
}) => {
  // Ten minutes ahead: without a fallback the plan would look long expired.
  await page.addInitScript(() => {
    const now = Date.now;
    Date.now = () => now() + 600000;
  });
  await signInStopped(page);
  await reset(page);
  await page.locator("#mission-submit").click();
  await expect(page.locator("#mission-approval")).toBeVisible();
  await expect(page.locator("#mission-approval-timer")).toHaveText(
    /^Approval window: (1[0-5]|[5-9]) s left$/,
  );
  // Approval stays possible; the server still enforces the real window.
  await expect(page.locator("#mission-approve-submit")).toBeEnabled();
  await page.locator("#mission-cancel").click();
  await expect(page.locator("#mission-outcome")).toHaveText(
    "Interrupted · not completed",
  );
  await expect(page.locator("#mission-pending")).toContainText(
    "You cancelled this inspection",
  );
});

test("the report marks the abnormal reading and the run list reads plainly", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signInStopped(page);
  await reset(page);
  await page.locator("#mission-scenario").selectOption("threshold");
  await page.locator("#mission-submit").click();
  await expect(page.locator("#mission-approval")).toBeVisible();
  await page.locator("#mission-password").fill(password);
  await page.locator("#mission-approve-submit").click();
  await expect(page.locator("#mission-outcome")).toHaveText(
    "Completed · findings to review",
    { timeout: 15000 },
  );
  const rows = page.locator("#mission-readings tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toHaveAttribute("data-result", "finding");
  await expect(rows.nth(0).locator("td").first()).toHaveText("Temperature");
  await expect(rows.nth(0).locator(".reading-finding")).toHaveText(
    "Outside reference range",
  );
  await expect(rows.nth(1).locator("td").last()).toHaveText("No finding");
  await expect(rows.nth(2).locator("td").last()).toHaveText("No finding");
  const latest = page.locator("#inspection-history li").first();
  await expect(latest.getByRole("button")).toContainText(
    "Pump P-101 · Threshold violation · Completed · findings to review",
    { timeout: 10000 },
  );
  await expect(latest).toContainText("1 finding ·");
  await expect(latest.getByRole("button")).toHaveAttribute(
    "aria-current",
    "true",
  );
  const axe = await new AxeBuilder({ page }).withTags(wcag).analyze();
  expect(axe.violations).toEqual([]);
});
