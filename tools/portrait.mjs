// Usage: node tools/portrait.mjs     Large pictures of the dog at rest and running, to tools/out/portrait.png. Needs the dev server.
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let errors = 0;
async function look(from, to, wait) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  page.on('console', (m) => { if (m.type() === 'error') { errors++; console.log(m.text().slice(0, 1500)); } });
  await page.goto(process.env.URL ?? 'http://127.0.0.1:5173/cursor_animation/');
  await page.mouse.move(...from);
  await page.waitForFunction(() => window.dbg?.dog.state === 'sit', null, { timeout: 15000 });
  await page.waitForTimeout(700);
  const src = await page.evaluate(({ to, wait }) => new Promise((done) => {
    const canvas = document.querySelector('#dog canvas');
    if (to) document.getElementById('lawn').dispatchEvent(new PointerEvent('pointermove', { clientX: to[0], clientY: to[1], isPrimary: true, bubbles: true }));
    setTimeout(() => requestAnimationFrame(() => done(canvas.toDataURL())), wait);
  }), { to, wait });
  await page.close();
  return src;
}
const all = await Promise.all([look([700, 450], null, 100), look([700, 450], [500, 560], 1600), look([200, 450], [1300, 450], 560), look([700, 120], [720, 860], 480)]);
const page = await browser.newPage({ viewport: { width: 1368, height: 1248 } });
await page.setContent(`<body style="margin:0;background:#d5e5c0;display:grid;grid-template-columns:1fr 1fr">${all.map((s) => `<img width=684 height=624 src="${s}">`).join('')}`);
await page.screenshot({ path: 'tools/out/portrait.png' });
await browser.close();
process.exit(errors ? 1 : 0);
