import { chromium } from "playwright";
import path from "path";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 1400 } });
page.on("pageerror", (err) => console.log("PAGE ERROR:", err.message));
page.on("console", (msg) => {
  if (msg.type() === "error" || msg.type() === "warning") console.log("CONSOLE", msg.type().toUpperCase() + ":", msg.text());
});

// Point this at any local video file to exercise the upload-and-merge flow:
//   node scripts/test_merge_flow.mjs /path/to/clip.mp4
if (!process.argv[2]) {
  console.error("Usage: node scripts/test_merge_flow.mjs /path/to/a/video/file.mp4");
  process.exit(1);
}
const videoPath = path.resolve(process.argv[2]);
await page.goto("http://localhost:3000/analyze", { waitUntil: "networkidle" });
await page.setInputFiles("#video-upload", videoPath);

await page.waitForFunction(() => document.body.innerText.includes("Detected entities"), null, {
  timeout: 180000,
  polling: 1000,
});
await page.waitForTimeout(500);
await page.screenshot({ path: "scripts/shots/merge-analyze.png", fullPage: true });
console.log("captured /analyze (done state)");

for (const [p, name] of [["/", "merge-overview"], ["/logs", "merge-logs"], ["/events", "merge-events"], ["/alerts", "merge-alerts"]]) {
  await page.goto(`http://localhost:3000${p}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `scripts/shots/${name}.png`, fullPage: true });
  console.log("captured", p);
}

await browser.close();
