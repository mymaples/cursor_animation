// Usage: node tools/preview.mjs     Makes the picture that chat apps show under a link, public/preview.jpg. Needs the dev server.
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(`${process.env.URL ?? 'http://127.0.0.1:5173/cursor_animation/'}hi`);
await page.waitForFunction(() => window.dbg?.dog.state === 'sit' && !dbg.dog.turning);
await page.evaluate(async () => {
  window.requestAnimationFrame = () => 0; // stop the page, then draw one large dog by hand
  await new Promise((done) => setTimeout(done, 100));
  const { pose, newMemory } = await import(`${location.pathname.replace(/hi$/, '')}src/pose.ts`);
  const dog = { ...dbg.dog, x: 570, y: 518, yaw: 0.95, time: 1 }, memory = newMemory();
  let shape;
  for (let i = 0; i < 60; i++) shape = pose(memory, dog, null, 1 / 60, dbg.cfg, 1);
  document.getElementById('controls').remove();
  document.querySelector('#tag p').remove();
  document.querySelector('h1').textContent = 'Hi!';
  Object.assign(document.getElementById('tag').style, { zoom: 2 });
  dbg.drawing.draw(dog, shape, 4);
});
await page.screenshot({ path: 'public/preview.jpg', type: 'jpeg', quality: 86 });
await browser.close();
