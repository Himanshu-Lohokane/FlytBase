import { chromium } from "playwright";
import path from "path";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 1060 } });
const filePath = "file://" + path.resolve("scripts/diagram.html").replace(/\\/g, "/");
await page.goto(filePath);
await page.waitForTimeout(200);
await page.screenshot({ path: "scripts/shots/diagram.png" });
console.log("rendered");
await browser.close();
