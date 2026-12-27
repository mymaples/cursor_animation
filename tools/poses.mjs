// Usage: node tools/poses.mjs     Close-ups of yawning, sleeping and the click reaction, to tools/out/poses.png. Needs the dev server.
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let errors = 0;
/** Freezes the page at one moment and takes a real screenshot around the dog, so hearts are included. */
async function shot(cursor, prepare, wait) {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 2 });
  page.on('console', (m) => { if (m.type() === 'error') { errors++; console.log(m.text().slice(0, 1500)); } });
  await page.goto(process.env.URL ?? 'http://127.0.0.1:5173/cursor_animation/');
  await page.waitForFunction(() => window.dbg);
  await page.evaluate(prepare);
  await page.mouse.move(...cursor);
  await page.waitForFunction(() => dbg.dog.state === 'sit' && !dbg.dog.turning, null, { timeout: 9000 });
  const d = await page.evaluate(() => ({ x: dbg.dog.x, y: dbg.dog.y }));
  if (wait.click) await page.mouse.click(d.x, d.y - 40);
  await page.waitForTimeout(wait.ms);
  await page.evaluate(() => { window.requestAnimationFrame = () => 0; document.getAnimations().forEach((a) => a.pause()); });
  const png = await page.screenshot({ clip: { x: d.x - 130, y: d.y - 150, width: 260, height: 220 } });
  await page.close();
  return 'data:image/png;base64,' + png.toString('base64');
}
const soon = () => { dbg.cfg.rest.yawn = 0.6; dbg.cfg.rest.sleep = 2.4; };
const R = [560, 350], L = [300, 350];
const shots = [];
for (const group of [
  [[R, soon, { ms: 1050 }], [L, soon, { ms: 1350 }], [R, soon, { ms: 4600 }], [L, soon, { ms: 4600 }]],
  [[R, () => {}, { click: true, ms: 150 }], [R, () => {}, { click: true, ms: 420 }], [L, () => {}, { click: true, ms: 600 }], [R, soon, { ms: 2700 }]],
]) shots.push(...await Promise.all(group.map((g) => shot(...g))));
const page = await browser.newPage({ viewport: { width: 1840, height: 780 } });
await page.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(4,1fr)">${shots.map((s) => `<img width=460 height=390 src="${s}">`).join('')}`);
await page.screenshot({ path: 'tools/out/poses.png' });
await browser.close();
process.exit(errors ? 1 : 0);
