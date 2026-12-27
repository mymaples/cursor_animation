// Usage: node tools/toys.mjs     Close-ups of the ball and the treats, to tools/out/toys.png. Needs the dev server.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
mkdirSync('tools/out', { recursive: true });
const URL = process.env.URL ?? 'http://127.0.0.1:5173/cursor_animation/';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let errors = 0;
/**
 * Starts with the dog sitting at `from`, uses a toy, and freezes the page the moment `when` is true, plus some frames.
 * `lands` is where the ball comes down: Math.random is fixed so that the landing place is known.
 */
async function shot({ note, collar = 'red', toy = 'ball', from = [450, 350], click, lands, to, when, frames = 0, wide = false }) {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 2 });
  page.setDefaultTimeout(6000);
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) { errors++; console.log(note, m.text().slice(0, 1500)); } });
  page.on('pageerror', (e) => { errors++; console.log(note, e.message); });
  await page.addInitScript((c) => localStorage.setItem('cursor-animals:dog', JSON.stringify({ name: 'Biscuit', collar: c })), collar);
  await page.goto(URL);
  await page.waitForFunction(() => window.dbg);
  await page.mouse.move(...from);
  await page.waitForFunction(() => dbg.dog.state === 'sit' && !dbg.dog.turning);
  if (toy === 'treat') { await page.locator('#treat').click(); await page.waitForFunction(() => !dbg.toys.treats.length && dbg.dog.state === 'sit'); }
  await page.evaluate(({ lands, when, frames }) => {
    if (lands) { const { left, right, top, bottom } = dbg.lawn; let n = 0; Math.random = () => (n++ % 2 ? (lands[1] - top) / (bottom - top) : (lands[0] - left) / (right - left)); }
    const test = new Function('dog', 'toys', `return ${when}`), real = requestAnimationFrame; let left = null;
    window.frozen = false;
    const watch = () => {
      if (left === null && test(dbg.dog, dbg.toys)) left = frames;
      if (left !== null && left-- <= 0) { window.requestAnimationFrame = () => 0; document.getAnimations().forEach((a) => a.pause()); window.frozen = true; return; }
      real(watch);
    };
    real(watch);
  }, { lands, when, frames });
  await page.mouse.click(...click);
  if (to) await page.mouse.move(...to);
  await page.waitForFunction(() => window.frozen).catch(() => { errors++; console.log(`${note}: never happened`); });
  const d = await page.evaluate(() => ({ x: dbg.dog.x, y: dbg.dog.y }));
  const [w, h] = wide ? [520, 440] : [260, 220];
  const png = await page.screenshot({ clip: { x: Math.min(Math.max(d.x - w / 2, 0), 900 - w), y: Math.min(Math.max(d.y - h * 0.68, 0), 700 - h), width: w, height: h } });
  await page.close();
  return { note, src: 'data:image/png;base64,' + png.toString('base64') };
}
const PICK = "dog.state === 'pick'", CARRY = "dog.state === 'carry' && dog.time > 0.35", GIVE = "dog.state === 'give' && dog.time > 0.2";
const shots = [];
for (const group of [
  [
    { note: 'in the air', click: [200, 520], lands: [700, 300], when: 'toys.ball?.time > 0.25', wide: true },
    { note: 'arriving', click: [200, 400], lands: [640, 350], when: "dog.state === 'fetch' && toys.ball.time > 0.45", wide: true },
    { note: 'picking up, right', click: [200, 400], lands: [640, 350], when: PICK, frames: 9 },
    { note: 'picking up, towards us', from: [450, 150], click: [450, 100], lands: [450, 500], when: PICK, frames: 9 },
  ], [
    { note: 'carrying left', click: [150, 350], lands: [750, 350], when: CARRY },
    { note: 'carrying right', click: [780, 350], lands: [150, 350], when: CARRY },
    { note: 'carrying towards us', click: [450, 600], lands: [450, 150], when: CARRY },
    { note: 'carrying away', click: [450, 60], lands: [450, 560], when: CARRY },
  ], [
    { note: 'putting it down', click: [200, 400], lands: [640, 350], when: GIVE },
    { note: 'brought back', click: [200, 400], lands: [640, 350], when: "toys.ball?.phase === 'dropped' && toys.ball.time > 1", collar: 'blue' },
    { note: 'yellow ball', click: [200, 400], lands: [640, 350], when: "toys.ball?.phase === 'dropped' && toys.ball.time > 1", collar: 'yellow' },
    { note: 'green ball', click: [200, 400], lands: [640, 350], when: "toys.ball?.phase === 'dropped' && toys.ball.time > 1", collar: 'green' },
  ], [
    { note: 'running to a treat', toy: 'treat', click: [250, 450], when: "dog.state === 'fetch' && dog.time > 0.12" },
    { note: 'eating', toy: 'treat', click: [250, 450], when: "dog.state === 'eat' && dog.time > 0.2" },
    { note: 'chewing', toy: 'treat', click: [250, 450], when: "dog.state === 'eat' && dog.time > 0.62" },
    { note: 'chewing, right', toy: 'treat', click: [650, 450], when: "dog.state === 'eat' && dog.time > 0.75" },
  ],
]) shots.push(...await Promise.all(group.map(shot)));
const page = await browser.newPage({ viewport: { width: 1840, height: 1560 } });
await page.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(4,1fr);font:16px system-ui">${shots.map((s) => `<div style="position:relative"><img width=460 height=390 src="${s.src}"><b style="position:absolute;left:8px;top:6px">${s.note}</b></div>`).join('')}`);
await page.screenshot({ path: 'tools/out/toys.png' });
await browser.close();
process.exit(errors ? 1 : 0);
