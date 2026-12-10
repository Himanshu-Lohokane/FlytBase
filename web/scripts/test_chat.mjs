import { chromium } from "playwright";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("console", (msg) => {
  if (msg.type() === "error") console.log("CONSOLE ERROR:", msg.text());
});

await page.goto("http://localhost:3000/ask", { waitUntil: "networkidle" });
await page.click('button:has-text("Show all truck events")');
await page.waitForSelector("text=thinking", { state: "attached", timeout: 5000 }).catch(() => {});
await page.waitForFunction(
  () => !document.body.innerText.includes("thinking"),
  { timeout: 30000 }
);
await page.screenshot({ path: "scripts/shots/ask-answered.png", fullPage: true });
console.log("done");
await browser.close();
