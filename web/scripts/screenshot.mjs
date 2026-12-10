import { chromium } from "playwright";

const pages = ["/", "/logs", "/events", "/alerts", "/ask"];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

for (const path of pages) {
  await page.goto(`http://localhost:3000${path}`, { waitUntil: "networkidle" });
  const name = path === "/" ? "overview" : path.slice(1);
  await page.screenshot({ path: `scripts/shots/${name}.png`, fullPage: true });
  console.log("captured", path);
}

await browser.close();
