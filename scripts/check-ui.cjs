const { chromium } = require("playwright-core");
const { mkdirSync } = require("node:fs");
const { pathToFileURL } = require("node:url");
mkdirSync("scratch", { recursive: true });
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(6000);
    const snap = (name) =>
      p.screenshot({
        path: "scratch/" + name + ".jpg",
        quality: 92,
        fullPage: true,
      });
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    const text = (s) => p.locator(s).innerText();
    const esc = () => p.keyboard.press("Escape");
    const fit = async () =>
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "overflow " + p.viewportSize().width,
      );
    const host = "http://127.0.0.1:4179/";
    await p.goto(host, { waitUntil: "networkidle" });
    for (const width of [320, 375, 390, 768, 851, 1024, 1440]) {
      await p.setViewportSize({ width, height: 900 });
      await fit();
    }
    await snap("desktop");
    await click("Enable sound");
    await click("Mute sound");
    await click("Zoom in");
    await click("Reset view");
    await click("Expand arena");
    await p.waitForSelector("dialog.expanded[open]");
    await esc();
    await click("How it works");
    await p.locator("dialog select").selectOption("version");
    assert.match(await text("dialog pre"), /version/);
    await esc();
    await click("Advanced settings");
    await p.locator(".options input[type=checkbox]").check();
    await esc();
    await click("Start sale");
    await click("Jump to both reads");
    assert.deepEqual(await p.locator(".lane .row span").allTextContents(), [
      "Read free",
      "Read free",
    ]);
    await snap("conflict");
    await click("Next event");
    await click("Previous event");
    await p.locator(".player input").press("End");
    assert.match(await text(".outcome"), /Oversold/);
    await p.getByText("Inspect transactions").click();
    await click("Next buyers");
    await p.getByText("Confirmations only").click();
    await click("Compare strategies");
    await p.waitForSelector(".compare-grid");
    for (const metric of ["p95", "elapsed", "confirmed"]) {
      await p.locator(".compare-grid select").selectOption(metric);
      assert.equal(await p.locator(".compare-grid button b").count(), 4);
    }
    await snap("comparison");
    const rows = await p
      .locator(".comparisons tbody tr td:nth-child(5)")
      .allTextContents();
    assert.equal(rows.length, 4);
    assert(+rows[0] > 1);
    assert.deepEqual(rows.slice(1), ["1", "1", "1"]);
    console.log("live confirmations", rows);
    await p.locator(".compare-grid button").nth(1).click();
    await p.locator(".player input").press("End");
    assert.match(await text(".outcome"), /one winner/);
    await click("Run history");
    assert.equal(await p.locator("dialog tbody tr").count(), 5);
    await p.locator("dialog tbody button").nth(2).click();
    assert.match(await text(".focus-label"), /Optimistic/);
    await click("New sale");
    await click("Advanced settings");
    await p.locator(".options input[type=range]").first().press("Home");
    await p.locator(".options input[type=range]").last().press("End");
    await click("Apply settings");
    await p.emulateMedia({ reducedMotion: "reduce" });
    await click("1,000");
    await click("Start sale");
    await p.waitForSelector(".outcome");
    assert.match(await text(".run-info"), /0 ms delay · 50% drop/);
    assert.equal(await p.locator(".cells span").count(), 1000);
    console.log("1000 local buyers", await text(".key"));
    for (const width of [320, 390, 768, 851, 1440]) {
      await p.setViewportSize({ width, height: 900 });
      await fit();
      assert(
        await p.evaluate(() => {
          const a = document
              .querySelector(".again .outline")
              .getBoundingClientRect(),
            b = document
              .querySelector(".again .primary")
              .getBoundingClientRect();
          return Math.abs(a.top - b.top) < 4 && a.right < b.left;
        }),
      );
      if (width === 320 || width === 390) await snap("finish" + width);
    }
    await click("New sale");
    await click("100");
    await p.route("**/api/run", (r) =>
      r.fulfill({ status: 503, body: "Unavailable" }),
    );
    await click("Start sale");
    await click("Use recorded mode");
    await click("Play recorded sale");
    await p.waitForSelector(".outcome");
    assert.match(await text(".run-info"), /Recorded/);
    console.log("POST outage fallback passed");
    await p.unroute("**/api/run");
    await p.route("**/api/run", (r) =>
      r.fulfill({ json: { configured: true, local: false } }),
    );
    await p.reload();
    await click("1,000");
    await click("Play recorded sale");
    assert.match(await text(".run-info"), /Recorded/);
    await p.unroute("**/api/run");
    const remote = [];
    p.on("request", (r) => {
      if (/^https?:/.test(r.url())) remote.push(r.url());
    });
    await p.context().setOffline(true);
    await p.goto(pathToFileURL("LastSeat.html").href, {
      waitUntil: "networkidle",
    });
    assert(
      await p.evaluate(() =>
        [...document.images].every((i) => i.naturalWidth > 0),
      ),
    );
    for (const count of ["10", "50", "100", "1,000"]) {
      await click(count);
      await click("Compare strategies");
      await p.waitForSelector(".compare-grid");
      assert.equal(await p.locator(".comparisons tbody tr").count(), 4);
      await p.locator(".compare-grid button").last().click();
      await p.waitForSelector(".outcome");
      assert.match(await text(".outcome"), /one winner/);
      await click("New sale");
    }
    assert.deepEqual(remote, []);
    assert.deepEqual(errors, []);
    console.log(
      "All 16 offline runs, zero network requests, 7 widths and UI checks passed",
    );
  } finally {
    await b.close();
  }
})();
