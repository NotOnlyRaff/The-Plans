// Renders an orthographic ID pass of out/body.glb in headless Chromium and writes out/idpass.json.
// Usage: node atlas.mjs [chromiumPath]  (then: node trace.mjs)
import { chromium } from "playwright-core";
import { readFileSync, writeFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const types = { ".html": "text/html", ".js": "text/javascript", ".glb": "model/gltf-binary" };
const browser = await chromium.launch({ executablePath: process.argv[2] || process.env.CHROMIUM_PATH || undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage();
await page.route("http://anatomy.local/**", (route) => {
  const path = normalize(decodeURIComponent(new URL(route.request().url()).pathname)).replace(/^([/\\])+/, "");
  if (path.startsWith("..")) return route.abort();
  try { return route.fulfill({ body: readFileSync(join(root, path)), contentType: types[extname(path)] ?? "application/octet-stream" }); } catch { return route.fulfill({ status: 404 }); }
});
await page.goto("http://anatomy.local/idpass.html");
await page.waitForFunction(() => document.title === "done", null, { timeout: 180000 });
writeFileSync(join(root, "out/idpass.json"), JSON.stringify(await page.evaluate(() => window.__out)));
await browser.close();
console.log("id pass written");
