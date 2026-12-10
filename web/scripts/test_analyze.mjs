import { chromium } from "playwright";
import path from "path";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 1200 } });
page.on("console", (msg) => {
  if (msg.type() === "error") console.log("CONSOLE ERROR:", msg.text());
});
page.on("pageerror", (err) => console.log("PAGE ERROR:", err.message));

await page.goto("http://localhost:3000/analyze", { waitUntil: "networkidle" });

const videoPath = path.resolve("../pipeline/data/raw_video.mp4");
await page.setInputFiles("#video-upload", videoPath);

await page.waitForFunction(
  () => document.body.innerText.includes("analyzing...") === false && document.body.innerText.includes("Detected entities"),
  { timeout: 120000 }
);

await page.screenshot({ path: "scripts/shots/analyze-done.png", fullPage: true });
console.log("done");
await browser.close();
