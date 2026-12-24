import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Owner standard (2026-12-11): [Robot mark] onesa robot, one accessible name,
// product name about 42% of the wordmark on the same baseline, never wrapping.
const wcag = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

function measure() {
  const box = (s) => document.querySelector(s).getBoundingClientRect();
  const size = (s) =>
    parseFloat(getComputedStyle(document.querySelector(s)).fontSize);
  const word = box(".onesa-lockup-word");
  const product = box(".onesa-lockup-product");
  const ws = size(".onesa-lockup-word");
  const ps = size(".onesa-lockup-product");
  // Same font family, so each baseline is its bottom minus the font's own descent.
  const context = document.createElement("canvas").getContext("2d");
  context.font = `800 100px ${getComputedStyle(document.querySelector(".onesa-lockup-word")).fontFamily}`;
  const descent = context.measureText("onesa").fontBoundingBoxDescent / 100;
  return {
    root: parseFloat(getComputedStyle(document.documentElement).fontSize),
    ratio: ps / ws,
    baselineGap: Math.abs(
      word.bottom - descent * ws - (product.bottom - descent * ps),
    ),
    markToWord: box(".onesa-lockup-mark").height / ws,
    oneLine: box(".onesa-lockup").height < ws * 1.6,
    fits: box(".onesa-lockup").right <= innerWidth,
    overflow: document.documentElement.scrollWidth > innerWidth,
  };
}

for (const colorScheme of ["light", "dark"])
  test(`the Onesa Robot lockup holds on every page (${colorScheme})`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const width of [320, 1440])
      for (const zoom of [1, 2])
        for (const path of ["/", "/privacy", "/no-such-page", "/console"]) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(path);
          await page.evaluate((scale) => {
            document.documentElement.style.setProperty(
              "font-size",
              `${scale * 100}%`,
              "important",
            );
          }, zoom);
          await expect(page.locator("header .onesa-lockup")).toHaveCount(1);
          await expect(
            page.getByRole("link", { name: "Onesa Robot", exact: true }),
          ).toHaveAttribute("href", "/");
          await expect(page.locator(".onesa-lockup-mark")).toHaveAttribute(
            "alt",
            "",
          );
          await expect(page.locator(".onesa-lockup-text")).toHaveAttribute(
            "aria-hidden",
            "true",
          );
          // The browser may apply a root text-size change a frame or two late,
          // so measure again until layout reflects the requested size.
          await expect(async () => {
            const shape = await page.evaluate(measure);
            const where = `${path} ${width}px ${zoom * 100}% ${JSON.stringify(shape)}`;
            expect(shape.root, where).toBe(16 * zoom);
            expect(shape.ratio, where).toBeGreaterThanOrEqual(0.4);
            expect(shape.ratio, where).toBeLessThanOrEqual(0.45);
            expect(shape.baselineGap, where).toBeLessThan(1.5);
            expect(shape.markToWord, where).toBeGreaterThan(0.5);
            expect(shape.markToWord, where).toBeLessThan(0.75);
            expect(shape.oneLine, where).toBe(true);
            expect(shape.fits, where).toBe(true);
            expect(shape.overflow, where).toBe(false);
          }).toPass({ timeout: 5_000 });
          if (zoom === 1) {
            const axe = await new AxeBuilder({ page })
              .include("header")
              .withTags(wcag)
              .analyze();
            expect(axe.violations).toEqual([]);
          }
        }
  });
