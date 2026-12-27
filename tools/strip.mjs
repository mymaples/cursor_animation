// Usage: node tools/strip.mjs [direction ...]    e.g. right up down-left
// Saves film strips of the dog running in each direction to tools/out/strip.png. Needs the dev server. Fails on any console error.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const URL = process.env.URL ?? 'http://127.0.0.1:5173/cursor_animation/';
export const GPU = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']; // without these, headless Chrome draws in software
const [L, R, T, B] = [200, 1240, 110, 860];
const ALL = {
  right: [[L, 450], [R, 450]], 'down-right': [[350, T], [1100, B]], down: [[700, T], [700, B]], 'down-left': [[1100, T], [350, B]],
  left: [[R, 450], [L, 450]], 'up-left': [[1100, B], [350, T]], up: [[700, B], [700, T]], 'up-right': [[350, B], [1100, T]],
};
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ALL);
const FRAMES = 7, GAP = 115;
mkdirSync('tools/out', { recursive: true });
let errors = 0;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: GPU });

async function strip(name) {
  const [from, to] = ALL[name];
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) { errors++; console.log(m.text().slice(0, 1500)); } });
  page.on('pageerror', (e) => { errors++; console.log(e.message); });
  await page.goto(URL);
  await page.mouse.move(...from);
  await page.waitForFunction(() => window.dbg?.dog.state === 'sit', null, { timeout: 15000 });
  await page.waitForTimeout(400);
  const shots = await page.evaluate(({ to, FRAMES, GAP }) => new Promise((done) => {
    const out = [], canvas = document.querySelector('#dog canvas');
    // Runs after the page has drawn in the same frame, so the canvas still holds the picture
    const grab = () => { const d = dbg.dog; out.push({ src: canvas.toDataURL(), note: `${d.state} ${Math.round(Math.hypot(d.vx, d.vy))}px/s ${Math.round(d.yaw * 57.3)}°` }); };
    let t0;
    const tick = () => {
      if (t0 === undefined) { grab(); t0 = performance.now(); document.getElementById('lawn').dispatchEvent(new PointerEvent('pointermove', { clientX: to[0], clientY: to[1], isPrimary: true, bubbles: true })); }
      else if (out.length < FRAMES ? performance.now() - t0 >= out.length * GAP : performance.now() - t0 > 3200) grab();
      if (out.length <= FRAMES) requestAnimationFrame(tick); else done(out);
    };
    requestAnimationFrame(tick);
  }), { to, FRAMES, GAP });
  await page.close();
  return { name, shots };
}

const rows = [];
for (let i = 0; i < names.length; i += 4) rows.push(...await Promise.all(names.slice(i, i + 4).map(strip)));
const W = 224, H = 200;
const sheet = await browser.newPage({ viewport: { width: (FRAMES + 1) * W, height: rows.length * H } });
await sheet.setContent(`<style>body{margin:0;background:#d5e5c0;font:12px system-ui}.r{display:flex;height:${H}px;position:relative}.c{width:${W}px;height:${H}px;position:relative;box-shadow:inset -1px -1px #b9cda0}img{width:${W}px;height:${H}px}b{position:absolute;left:6px;top:4px;z-index:1}i{position:absolute;left:6px;bottom:4px;color:#666}</style>
${rows.map((r) => `<div class=r><b>${r.name}</b>${r.shots.map((s) => `<div class=c><img src="${s.src}"><i>${s.note}</i></div>`).join('')}</div>`).join('')}`);
await sheet.screenshot({ path: 'tools/out/strip.png' });
console.log('saved tools/out/strip.png');
await browser.close();
process.exit(errors ? 1 : 0);
