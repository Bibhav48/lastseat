const { chromium } = require("playwright-core");
(async () => {
  const b = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 1120, height: 700 } });
    p.on("console", (m) => console.log(m.text().slice(0, 180)));
    p.on("pageerror", console.error);
    await p.goto("http://127.0.0.1:5173/art/");
    await p.waitForFunction(() => window.ready, null, { timeout: 16000 });
    const url = await p.evaluate(() =>
      document.querySelector("canvas").toDataURL("image/webp", 0.95),
    );
    require("fs").writeFileSync(
      "public/arena.webp",
      Buffer.from(url.split(",")[1], "base64"),
    );
  } finally {
    await b.close();
  }
})();
