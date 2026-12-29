import { readFileSync, readdirSync } from "node:fs";
const root = "dist";
const text = (path: string) => readFileSync(root + path, "utf8");
const asset = (path: string, mime: string) =>
  "data:" + mime + ";base64," + readFileSync(root + path).toString("base64");
let html = text("/index.html");
const js = html.match(/<script [^>]*src="([^"]+)"><\/script>/)!;
const css = html.match(/<link rel="stylesheet" [^>]*href="([^"]+)">/)!;
const traces = Object.fromEntries(
  readdirSync(root + "/traces")
    .filter((f) => f.endsWith(".json"))
    .map((f) => ["/traces/" + f, JSON.parse(text("/traces/" + f))]),
);
if (Object.keys(traces).length !== 16) throw Error("Expected 16 runs");
const styles = text(css[1]).replace(
  /url\(["']?(\/assets\/[^"')]+\.woff2)["']?\)/g,
  (_, path) => "url(" + asset(path, "font/woff2") + ")",
);
const mark = asset("/mark.svg", "image/svg+xml");
const source = text(js[1])
  .replaceAll("/arena.webp", asset("/arena.webp", "image/webp"))
  .replaceAll("/mark.svg", mark)
  .replace(/<\/script/gi, "<\\/script");
html = html
  .replace(
    js[0],
    () =>
      "<script>window.lastSeatArchive=" +
      JSON.stringify(traces) +
      '</script><script type="module">' +
      source +
      "</script>",
  )
  .replace(css[0], () => "<style>" + styles + "</style>")
  .replace("/mark.svg", mark);
await Bun.write("LastSeat.html", html);
