import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { robotLockup } from "../scripts/brand-lockup.mjs";

test("every page header starts with the one Onesa Robot lockup", async () => {
  assert.match(robotLockup, /aria-label="Onesa Robot"/);
  assert.match(
    robotLockup,
    /<img class="onesa-lockup-mark" src="\/brand\/icons\/v1\/onesa-robot.svg" alt=""/,
  );
  assert.match(
    robotLockup,
    /aria-hidden="true"><span class="onesa-lockup-word">onesa<\/span> <span class="onesa-lockup-product">robot<\/span>/,
  );
  for (const file of [
    "index.html",
    "console.html",
    "privacy.html",
    "404.html",
  ]) {
    const page = await readFile(
      new URL("../public/" + file, import.meta.url),
      "utf8",
    );
    assert.ok(
      page.includes('<header class="site-header">' + robotLockup),
      file,
    );
    assert.equal(page.split('class="onesa-lockup"').length, 2, file);
    assert.doesNotMatch(page, /class="wordmark"/, file);
  }
});
