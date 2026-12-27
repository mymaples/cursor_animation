// Usage: node tools/check.mjs [names]     Browser checks. Needs the dev server. Takes about 45 seconds.
// With names, such as "naming fits", only those run. "smooth" must have the computer to itself.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const URL = process.env.URL ?? 'http://127.0.0.1:5173/cursor_animation/';
mkdirSync('tools/out', { recursive: true });
let failed = 0;
const report = (ok, name, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail && `  (${detail})`}`); };
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'], // without these, headless Chrome draws in software
});

/** `before` is code to run in the page before its own scripts. */
async function open(options, path = '', before) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  if (before) await page.addInitScript(before);
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) report(false, 'console', m.text()); });
  page.on('pageerror', (e) => report(false, 'page error', e.message));
  await page.goto(URL + path);
  await page.waitForFunction(() => window.dbg);
  return page;
}
const sitting = (page) => page.waitForFunction(() => dbg.dog.state === 'sit' && !dbg.dog.turning && dbg.dog.vx === 0 && dbg.dog.vy === 0, null, { timeout: 8000 });
const dog = (page) => page.evaluate(() => ({ ...dbg.dog }));
const onLawn = (page) => page.evaluate(() => { const { dog: d, lawn: l } = dbg; return d.x >= l.left && d.x <= l.right && d.y >= l.top && d.y <= l.bottom; });
const toys = (page) => page.evaluate(() => dbg.toys);
/** Waits until the ball has been brought back. */
const back = (page) => page.waitForFunction(() => dbg.toys.ball?.phase === 'dropped', null, { timeout: 8000 });
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };

async function mouse() {
  const page = await open(DESKTOP);
  await page.mouse.move(400, 450);
  await sitting(page);
  const ms = await page.evaluate(() => new Promise((done) => {
    const from = { ...dbg.dog }, t0 = performance.now();
    document.getElementById('lawn').dispatchEvent(new PointerEvent('pointermove', { clientX: 1100, clientY: 300, isPrimary: true, bubbles: true }));
    const tick = () => (Math.hypot(dbg.dog.x - from.x, dbg.dog.y - from.y) > 1 ? done(performance.now() - t0) : requestAnimationFrame(tick));
    tick();
  }));
  report(ms < 100, 'mouse: sets off within 100 ms', `${Math.round(ms)} ms`);
  await sitting(page);
  const still = await page.evaluate(() => new Promise((done) => {
    const a = JSON.stringify([dbg.dog.x, dbg.dog.y, dbg.dog.yaw]); let n = 0, moved = 0;
    const tick = () => { if (JSON.stringify([dbg.dog.x, dbg.dog.y, dbg.dog.yaw]) !== a) moved++; if (++n < 120) requestAnimationFrame(tick); else done(moved); };
    tick();
  }));
  report(still === 0, 'mouse: no twitching once it has stopped');
  await page.screenshot({ path: 'tools/out/desktop.png' });

  await page.setViewportSize({ width: 700, height: 620 });
  await page.waitForTimeout(400);
  report(await onLawn(page), 'resize: still on the lawn in a smaller window');
  await sitting(page);
}

async function turning() {
  // Lead it round in circles: it should keep turning the same way, not swing back and forth
  const page = await open(DESKTOP);
  await page.mouse.move(720, 200);
  await sitting(page);
  const back = await page.evaluate(() => new Promise((done) => {
    const el = document.getElementById('lawn'), t0 = performance.now(); let back = 0, yaw = dbg.dog.yaw;
    const tick = () => {
      const t = (performance.now() - t0) / 1000, a = t * Math.PI - Math.PI / 2; // one lap in 2 s
      el.dispatchEvent(new PointerEvent('pointermove', { clientX: 720 + 420 * Math.cos(a), clientY: 450 + 300 * Math.sin(a), isPrimary: true, bubbles: true }));
      const turned = Math.atan2(Math.sin(dbg.dog.yaw - yaw), Math.cos(dbg.dog.yaw - yaw)); yaw = dbg.dog.yaw;
      if (t > 1 && turned < 0) back -= turned;
      if (t < 6) requestAnimationFrame(tick); else done(back * 57.3 / 2.5);
    };
    tick();
  }));
  report(back < 40, 'circles: turns smoothly', `${Math.round(back)} degrees of swinging back per lap`);
}

async function keyboard() {
  const page = await open(DESKTOP);
  await page.keyboard.press('Tab');
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(900);
  await page.keyboard.up('ArrowRight');
  await sitting(page);
  report((await dog(page)).x > 850 && await page.locator('#marker').isVisible(), 'keyboard: follows the arrow-key marker');
}

async function touch() {
  const page = await open(PHONE);
  await sitting(page);
  const cdp = await page.context().newCDPSession(page);
  const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await send('touchStart', 200, 300);
  for (let i = 1; i <= 20; i++) { await send('touchMove', 200 + i * 6, 300 + i * 22); await page.waitForTimeout(16); }
  await send('touchEnd');
  await sitting(page);
  const d = await dog(page);
  report(Math.hypot(d.x - 320, d.y - 740) < 140, 'touch: follows a dragged finger', `dog at ${Math.round(d.x)},${Math.round(d.y)}, finger at 320,740`);
  report(await page.evaluate(() => scrollY === 0 && visualViewport.scale === 1), 'touch: dragging does not scroll or zoom');
  await page.screenshot({ path: 'tools/out/phone.png' });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(400);
  report(await onLawn(page), 'touch: still on the lawn after turning the phone');
}

async function petting() {
  const page = await open(DESKTOP);
  await page.mouse.move(700, 400);
  await sitting(page);
  const on = async () => { const d = await dog(page); return [d.x, d.y - 40]; };
  await page.mouse.move(...await on());
  await page.waitForTimeout(50);
  report(await page.evaluate(() => document.getElementById('lawn').style.cursor) === 'pointer', 'click: the cursor shows the dog can be clicked');
  await page.mouse.click(...await on());
  await page.waitForTimeout(120);
  report((await dog(page)).state === 'happy' && await page.locator('.heart').count() === 5, 'click: happy, with hearts');
  for (let i = 0; i < 10; i++) await page.mouse.click(...await on(), { delay: 0 });
  await page.waitForTimeout(2600);
  report((await dog(page)).state === 'sit' && await page.locator('.heart').count() === 0, 'click: ten quick clicks leave nothing behind');
  const at = await dog(page);
  await page.mouse.click(at.x + 110, at.y - 40);
  await page.waitForTimeout(80);
  report((await dog(page)).state !== 'happy' && (await toys(page)).ball?.phase === 'thrown', 'click: next to the dog throws the ball and does not pet it');
  await back(page);
  await sitting(page);
  await page.keyboard.press('p');
  await page.waitForTimeout(80);
  report((await dog(page)).state === 'happy', 'keyboard: P pets the dog');
}

async function tap() {
  const page = await open(PHONE);
  await sitting(page);
  const d = await dog(page);
  await page.touchscreen.tap(d.x, d.y - 28);
  await page.waitForTimeout(100);
  report((await dog(page)).state === 'happy', 'touch: tapping the dog pets it');
}

async function ball() {
  const page = await open(DESKTOP);
  const hint = page.locator('#play-hint');
  report(!await hint.isVisible(), 'ball: its hint waits for the first chase');
  await page.mouse.move(400, 450);
  await sitting(page);
  await page.waitForTimeout(100);
  report(await hint.isVisible() && /^Click the grass to throw the ball\.$/.test((await hint.innerText()).trim()), 'ball: the hint says how to throw it', await hint.innerText());
  await page.screenshot({ path: 'tools/out/hint.png' });
  await page.mouse.click(400, 450);
  await page.waitForTimeout(150);
  const one = await toys(page);
  report(one.ball?.phase === 'thrown' && (await dog(page)).state === 'fetch' && await page.locator('.toy canvas').count() === 1, 'ball: a click throws it and the dog goes after it');
  await page.mouse.click(400, 450);
  await page.waitForTimeout(700);
  report((await toys(page)).count === one.count && !await hint.isVisible(), 'ball: one at a time, and the hint is gone');
  await page.waitForFunction(() => dbg.dog.state === 'carry', null, { timeout: 8000 });
  await page.waitForTimeout(50);
  report(await page.locator('.toy').count() === 0, 'ball: not on the grass while the dog has it');
  await page.mouse.move(1100, 300);
  await back(page);
  const { to } = (await toys(page)).ball;
  report(Math.hypot(to.x - 1100, to.y - 300) < 110, 'ball: brought to where the cursor is now', `${Math.round(Math.hypot(to.x - 1100, to.y - 300))} px away`);
  await page.waitForFunction(() => !dbg.toys.ball && !document.querySelector('.toy'), null, { timeout: 5000 });
  await button(page, 'Ball').click();
  await page.waitForTimeout(60);
  report((await toys(page)).ball?.phase === 'thrown', 'ball: the button throws one too');
  await back(page);
  report(await onLawn(page), 'ball: the dog is still on the lawn');
}

async function treats() {
  const page = await open(DESKTOP);
  await page.mouse.move(700, 400);
  await sitting(page);
  await button(page, 'Treat').click();
  const pressed = await button(page, 'Treat').getAttribute('aria-pressed') + await button(page, 'Ball').getAttribute('aria-pressed');
  report((await toys(page)).treats.length === 1 && pressed === 'truefalse', 'treat: the button drops one and selects treats');
  await page.waitForFunction(() => !dbg.toys.treats.length && dbg.dog.state === 'sit', null, { timeout: 8000 });
  for (const [x, y] of [[1300, 200], [0, 0], [1439, 700], [100, 780], [900, 500]]) await page.mouse.click(x, y);
  await page.waitForTimeout(40);
  const five = await toys(page);
  await page.mouse.click(600, 600);
  await page.waitForTimeout(40);
  const shaking = await page.evaluate(() => document.querySelector('#treat svg').getAnimations().length);
  report(five.treats.length === 5 && (await toys(page)).count === five.count && shaking === 1, 'treat: five at most, then the button shakes', `${five.treats.length} on the lawn`);
  await button(page, 'Name').click();
  await page.waitForTimeout(100);
  report(await page.evaluate(() => dbg.toys.treats.every((t) => t.to.y <= dbg.lawn.bottom)), 'treat: none is hidden behind the name panel');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !dbg.toys.treats.length, null, { timeout: 20000 });
  await sitting(page);
  report(await page.locator('.toy').count() === 0 && await onLawn(page), 'treat: all are eaten, corners included, and then the dog rests');
}

async function toysByTouch() {
  const page = await open(PHONE);
  await sitting(page);
  const cdp = await page.context().newCDPSession(page);
  const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await send('touchStart', 100, 250);
  for (let i = 1; i <= 8; i++) { await send('touchMove', 100 + i * 10, 250); await page.waitForTimeout(10); }
  await send('touchEnd');
  await send('touchStart', 300, 600);
  await page.waitForTimeout(400);
  await send('touchEnd');
  await page.waitForTimeout(60);
  report((await toys(page)).count === 0, 'touch: dragging and holding use no toy');
  await sitting(page);
  await page.touchscreen.tap(80, 250);
  await page.waitForTimeout(60);
  report((await toys(page)).ball?.phase === 'thrown', 'touch: a tap throws the ball');
  await back(page);
  const { to } = (await toys(page)).ball;
  report(Math.hypot(to.x - 80, to.y - 250) < 90, 'touch: it comes back to the tapped place', `${Math.round(Math.hypot(to.x - 80, to.y - 250))} px away`);
  await page.screenshot({ path: 'tools/out/phone-ball.png' });
}

async function toysByKeys() {
  const page = await open(DESKTOP);
  await sitting(page);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(60);
  report((await toys(page)).ball?.phase === 'thrown' && await page.locator('#marker').isVisible(), 'keyboard: Enter throws the ball from the marker');
  await page.keyboard.press('p');
  await page.waitForTimeout(80);
  report((await dog(page)).state === 'fetch' && await page.locator('.heart').count() === 5, 'keyboard: petting a busy dog shows hearts and does not stop it');
  await back(page);
  for (const key of ['Tab', 'Tab', 'Enter', 'Shift+Tab', 'Shift+Tab', 'Space']) await page.keyboard.press(key);
  await page.waitForTimeout(60);
  report((await toys(page)).treats.length === 2, 'keyboard: the Treat button and then Space each drop a treat', `${(await toys(page)).treats.length}`);
}

async function sleeping() {
  const page = await open(DESKTOP);
  await page.mouse.move(700, 400);
  await sitting(page);
  const t0 = Date.now();
  await page.waitForFunction(() => dbg.dog.state === 'sleep', null, { timeout: 12000 });
  const fell = (Date.now() - t0) / 1000;
  report(fell > 7 && fell < 8.6, 'sleep: 8 seconds after sitting down', `${fell.toFixed(1)} s`);
  await page.waitForSelector('.z', { state: 'attached', timeout: 3000 });
  await page.mouse.move(702, 401);
  await page.waitForTimeout(100);
  report((await dog(page)).state === 'sleep', 'sleep: a twitch of the mouse does not wake it');
  await page.mouse.move(1200, 200);
  await page.waitForTimeout(500);
  report((await dog(page)).state === 'run', 'sleep: up and running within 0.5 s when the cursor moves away');
}

const heading = (page) => page.locator('h1').innerText();
const label = (page) => page.locator('#dog canvas').getAttribute('aria-label');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const address = (page) => page.url().slice(URL.length - 1);
const saved = (page) => page.evaluate(() => JSON.stringify({ ...localStorage }));
/** How many blue pixels of the dog can be seen. Only the collar is ever blue. */
async function blueOnDog(page) {
  const { x, y } = await dog(page);
  const png = await page.screenshot({ clip: { x: x - 70, y: y - 110, width: 140, height: 110 } });
  return page.evaluate(async (src) => {
    const image = new Image(); image.src = src; await image.decode();
    const c = new OffscreenCanvas(image.width, image.height).getContext('2d'); c.drawImage(image, 0, 0);
    const { data } = c.getImageData(0, 0, image.width, image.height); let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 2] > data[i] + 60) n++;
    return n;
  }, `data:image/png;base64,${png.toString('base64')}`);
}
const WITH_CLIPBOARD = { ...DESKTOP, permissions: ['clipboard-read', 'clipboard-write'] };

async function naming() {
  const page = await open(WITH_CLIPBOARD);
  const sent = [];
  page.on('request', (q) => sent.push(q.url() + JSON.stringify(q.headers()) + (q.postData() ?? '')));
  report(await heading(page) === 'Biscuit' && await label(page) === 'Biscuit, a corgi with a red collar', 'name: starts as Biscuit with a red collar', await label(page));

  // Follow the mouse to the button, so the dog is right where the panel opens
  const at = await button(page, 'Name').boundingBox();
  await page.mouse.move(at.x + 10, at.y - 5);
  await sitting(page);
  await page.evaluate(() => {
    let { x, y } = dbg.dog; window.jump = 0;
    const tick = () => { jump = Math.max(jump, Math.hypot(dbg.dog.x - x, dbg.dog.y - y)); ({ x, y } = dbg.dog); requestAnimationFrame(tick); };
    tick();
  });
  await button(page, 'Name').click();
  await page.waitForTimeout(900);
  const top = await page.locator('#controls').evaluate((el) => el.getBoundingClientRect().top);
  const jump = await page.evaluate(() => jump);
  report((await dog(page)).y <= top && jump > 0 && jump < 40, 'name: the dog walks clear of the panel', `at most ${Math.round(jump)} px in one frame`);

  const field = page.getByLabel('Name', { exact: true });
  report(await field.evaluate((el) => el === document.activeElement), 'name: the field is ready to type in');
  await page.keyboard.type('<b>Rex</b>');
  await page.getByLabel('Blue').check({ force: true });
  report(await heading(page) === '<b>Rex</b>' && await page.locator('h1 b').count() === 0, 'name: shown exactly as typed, never as HTML', await heading(page));
  report(await label(page) === '<b>Rex</b>, a corgi with a blue collar', 'name: the collar changes at once');
  await sitting(page);
  const blue = await blueOnDog(page);
  report(blue >= 60, 'name: the new collar can be seen while choosing it', `${blue} pixels`);
  await page.screenshot({ path: 'tools/out/naming.png' });
  await button(page, 'Done').click();
  report(await button(page, 'Name').evaluate((el) => el === document.activeElement), 'name: Done goes back to the Name button');

  await button(page, 'Share').click();
  await page.waitForFunction(() => document.querySelector('[role=status]').textContent === 'Link copied', null, { timeout: 2000 });
  const link = await page.evaluate(() => navigator.clipboard.readText());
  report(link === `${URL}hi#n=%3Cb%3ERex%3C%2Fb%3E&c=blue`, 'share: copies the link', link);

  await page.reload();
  await page.waitForFunction(() => window.dbg);
  report(await label(page) === '<b>Rex</b>, a corgi with a blue collar', 'name: still there after reloading');
  await page.goto(link);
  await page.waitForFunction(() => window.dbg);
  report(sent.length > 5 && !sent.some((q) => /Rex/.test(q)), 'share: the name is in no network request', `${sent.length} requests`);

  await page.goto(URL);
  await button(page, 'Name').click();
  await field.fill('👨‍👩‍👧‍👦'.repeat(13));
  report(await field.inputValue() === '👨‍👩‍👧‍👦'.repeat(12), 'name: the field stops at 12 characters, counting an emoji as one');
  await field.fill('');
  await page.keyboard.press('Escape');
  report(await heading(page) === 'Biscuit' && await button(page, 'Name').isVisible(), 'name: left empty it is Biscuit, and Escape closes the panel');
}

async function friend() {
  const page = await open(DESKTOP, `hi#n=${encodeURIComponent('小 麻糬🐾')}&c=green`);
  report(await heading(page) === 'Meet 小 麻糬🐾!' && await page.getByText('A friend sent you this dog.').isVisible(), 'friend: is introduced to the dog', await heading(page));
  report(await label(page) === '小 麻糬🐾, a corgi with a green collar', 'friend: sees the right collar');
  await sitting(page);
  await page.screenshot({ path: 'tools/out/friend.png' });
  report(await saved(page) === '{}' && !await button(page, 'Name').isVisible(), 'friend: nothing is saved on the device');
  await button(page, 'Make your own').click();
  report(address(page) === '/' && await heading(page) === 'Biscuit' && await page.getByLabel('Name', { exact: true }).isVisible(), 'friend: Make your own starts a new dog at /', address(page));
  await page.keyboard.type('Rex');
  await page.keyboard.press('Enter');
  const mine = await saved(page);

  await page.goto(`${URL}hi#n=Mochi&c=yellow`);
  await page.waitForFunction(() => window.dbg);
  report(await button(page, 'Back to Rex').isVisible() && await saved(page) === mine, 'friend: a visitor with a dog is offered the way back to it');
  await page.evaluate(() => { location.hash = '#n=Coco&c=pink'; });
  await page.waitForTimeout(100);
  report(await heading(page) === 'Meet Coco!' && await label(page) === 'Coco, a corgi with a pink collar', 'friend: a second link in the same tab works');
  await button(page, 'Back to Rex').click();
  report(address(page) === '/' && await heading(page) === 'Rex' && await saved(page) === mine, 'friend: goes back to their own dog at /');

  for (const damaged of ['hi', 'hi#', 'hi#n=%E9%BA&c=%', 'hi#n=%20&c=plaid']) {
    await page.goto('about:blank');
    await page.goto(URL + damaged);
    await page.waitForFunction(() => window.dbg);
    if (await label(page) !== 'Biscuit, a corgi with a red collar') report(false, `friend: damaged link ${damaged}`, await label(page));
  }
}

async function blocked() {
  const page = await open(WITH_CLIPBOARD, '', () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }));
  await button(page, 'Name').click();
  await page.keyboard.type('Rex');
  await page.keyboard.press('Enter');
  await button(page, 'Share').click();
  await page.waitForTimeout(200);
  report(await heading(page) === 'Rex' && (await page.evaluate(() => navigator.clipboard.readText())).endsWith('/hi#n=Rex&c=red'), 'storage blocked: naming and sharing still work');
}

async function sheet() {
  // The share sheet belongs to the phone, so it is replaced here. How it behaves is checked by hand.
  const page = await open(PHONE, 'hi#n=Mochi&c=blue', () => {
    window.shared = []; window.answer = 'ok';
    navigator.share = async (data) => { shared.push(data); if (answer !== 'ok') throw new DOMException('no', answer); };
    navigator.clipboard.writeText = async () => { throw new DOMException('no', 'NotAllowedError'); };
  });
  const url = `${URL}hi#n=Mochi&c=blue`;
  const quiet = async () => await page.locator('[role=status]').innerText() === '' && !await page.getByLabel('Copy this link').isVisible();
  await button(page, 'Share').tap();
  report(JSON.stringify(await page.evaluate(() => shared)) === JSON.stringify([{ text: 'Meet Mochi!', url }]) && await quiet(), 'phone: Share opens the share sheet with the dog on screen');
  await page.evaluate(() => { answer = 'AbortError'; });
  await button(page, 'Share').tap();
  await page.waitForTimeout(100);
  report(await quiet(), 'phone: closing the share sheet shows nothing');
  await page.evaluate(() => { answer = 'NotAllowedError'; });
  await button(page, 'Share').tap();
  const field = page.getByLabel('Copy this link');
  await field.waitFor({ timeout: 1000 });
  report(await field.inputValue() === url && await field.evaluate((el) => el.selectionEnd - el.selectionStart === el.value.length), 'phone: when nothing else works, the link is shown and selected');
  await page.screenshot({ path: 'tools/out/link.png' });
}

async function fits() {
  const wide = 'W'.repeat(12);
  await Promise.all([[360, 640], [844, 390], [1440, 900]].map(async ([width, height]) => {
    const page = await open({ ...(width < 1000 ? PHONE : DESKTOP), viewport: { width, height } });
    const check = async (what) => {
      const bad = await page.evaluate(() => {
        const seen = (el) => el.checkVisibility() && getComputedStyle(el).pointerEvents !== 'none';
        const boxes = [...document.querySelectorAll('#controls button, #controls input:not([type=radio]), #controls fieldset label')].filter(seen).map((el) => ({ el, r: el.getBoundingClientRect() }));
        const out = boxes.filter(({ r }) => r.width < 44 || r.height < 44 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight);
        const over = boxes.filter(({ r }, i) => boxes.some(({ r: q }, j) => i < j && r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1));
        const cut = [...document.querySelectorAll('h1, #controls button')].filter((el) => {
          if (!el.checkVisibility()) return false;
          const text = document.createRange(); text.selectNodeContents(el);
          const t = text.getBoundingClientRect(), r = el.getBoundingClientRect();
          return t.left < r.left || t.right > r.right || t.top < r.top || t.bottom > r.bottom || r.right > innerWidth
            || (!el.querySelector('bdi') && text.getClientRects().length > 1 && t.height > 30 && !/ /.test(el.textContent)); // a single word broken in two
        });
        const { lawn } = dbg;
        return [...[...out, ...over].map(({ el, r }) => `${el.textContent || el.id} ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}`), ...cut.map((el) => `cut off: ${el.textContent}`), ...(lawn.bottom - lawn.top < 60 ? [`lawn only ${Math.round(lawn.bottom - lawn.top)} px high`] : [])];
      });
      report(bad.length === 0, `fits: ${what} at ${width}x${height}`, bad.join('; '));
    };
    await check('buttons');
    await button(page, 'Name').click();
    await page.getByLabel('Name', { exact: true }).fill(wide);
    await page.waitForTimeout(100);
    await check('name panel');
    await sitting(page);
    await page.screenshot({ path: `tools/out/naming-${width}.png` });
    await button(page, 'Done').click();
    await page.goto(`${URL}hi#n=${wide}&c=purple`);
    await page.waitForFunction(() => window.dbg);
    await page.waitForTimeout(100);
    await check('friend page with the widest names');
    await page.screenshot({ path: `tools/out/friend-${width}.png` });
  }));
}

async function keysOnly() {
  const page = await open(WITH_CLIPBOARD);
  const press = async (...keys) => { for (const key of keys) await page.keyboard.press(key); };
  await press('Tab', 'Tab', 'Tab', 'Tab', 'Enter'); // the lawn, Ball, Treat, Name
  await page.keyboard.type('Pip');
  await press('Tab', 'ArrowRight', 'Tab', 'Enter');
  report(await label(page) === 'Pip, a corgi with a pink collar', 'keyboard: names the dog and picks a collar', await label(page));
  await press('Tab', 'Enter');
  await page.waitForTimeout(200);
  report((await page.evaluate(() => navigator.clipboard.readText())).endsWith('/hi#n=Pip&c=pink'), 'keyboard: shares the dog');
}

async function flat() {
  const page = await open(DESKTOP, '', () => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind === 'webgl2' ? null : real.call(this, kind, ...rest); };
    navigator.clipboard.writeText = async (text) => { window.copied = text; };
  });
  await button(page, 'Name').click();
  await page.keyboard.type('Rex');
  await page.getByLabel('Green').check({ force: true });
  await button(page, 'Done').click();
  await button(page, 'Share').click();
  report(await heading(page) === 'Rex' && await page.evaluate(() => copied) === `${URL}hi#n=Rex&c=green`, 'no WebGL 2: naming and sharing still work');
  await page.mouse.click(500, 300);
  report(!await page.locator('#toys').isVisible() && !await page.locator('#play-hint').isVisible(), 'no WebGL 2: no toys without a dog to play with');
}

async function composing() {
  const page = await open(DESKTOP);
  const cdp = await page.context().newCDPSession(page);
  await button(page, 'Name').click();
  const field = page.getByLabel('Name', { exact: true });
  await field.fill('');
  const half = 'xiao ma ci tuan'; // longer than 12 before it turns into Chinese
  await cdp.send('Input.imeSetComposition', { text: half, selectionStart: half.length, selectionEnd: half.length });
  report(await field.inputValue() === half, 'composing: text that is still being composed is left alone', await field.inputValue());
  await cdp.send('Input.insertText', { text: '小麻糍团' });
  report(await field.inputValue() === '小麻糍团' && await heading(page) === '小麻糍团', 'composing: the finished name is used', await heading(page));
}

async function panel() {
  const page = await open(DESKTOP, '?tune');
  await page.getByLabel('Top speed').fill('1000');
  report(await page.evaluate(() => dbg.cfg.topSpeed) === 1000, 'settings panel changes the dog');
  await page.getByRole('button', { name: 'Reset' }).click();
  report(await page.evaluate(() => dbg.cfg.topSpeed) === 700, 'settings panel resets');
  await page.mouse.move(500, 400); await sitting(page);
  await page.screenshot({ path: 'tools/out/panel.png' });
}

/** Run alone: anything else running at the same time spoils the numbers. */
async function smoothness(name, options, slowdown, target) {
  const page = await open(options);
  if (slowdown > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slowdown });
  for (const [part, seconds] of [['chase', 8], ['ball and treats', 5]]) {
    const { gaps, most } = await page.evaluate(({ part, seconds }) => new Promise((done) => {
      const el = document.getElementById('lawn'), out = [], t0 = performance.now(); let last = t0, most = 0, next = 0, n = 0;
      const tick = (now) => {
        out.push(now - last); last = now;
        const t = (now - t0) / 1000;
        const at = { clientX: innerWidth * (0.5 + 0.45 * Math.sin(t * 1.7)), clientY: innerHeight * (0.5 + 0.45 * Math.cos(t * 2.3)), isPrimary: true, bubbles: true };
        el.dispatchEvent(new PointerEvent('pointermove', at));
        if (part !== 'chase' && t > next) { document.getElementById(n++ % 2 ? 'ball' : 'treat').click(); next = t + 0.25; }
        most = Math.max(most, document.querySelectorAll('.toy').length);
        if (t < seconds) requestAnimationFrame(tick); else done({ gaps: out.slice(30), most });
      };
      requestAnimationFrame(tick);
    }), { part, seconds });
    const fps = 1000 / (gaps.reduce((a, b) => a + b) / gaps.length);
    const slow = gaps.filter((g) => g > 25).length;
    const sharp = await page.evaluate(() => dbg.drawing.sharpness);
    report(fps >= target && (part === 'chase' || most >= 5), `smooth: ${name}, ${part}`, `${fps.toFixed(1)} fps, ${slow} of ${gaps.length} frames late, sharpness ${sharp}${most ? `, up to ${most} toys` : ''}`);
  }
  // Draw many times in a row and wait for the graphics card to finish
  const card = await page.evaluate(() => {
    const canvas = document.querySelector('#dog canvas'), gl = canvas.getContext('webgl2'), px = new Uint8Array(4);
    const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    wait(); const t = performance.now();
    for (let i = 0; i < 200; i++) gl.drawArrays(gl.TRIANGLES, 0, 3);
    wait();
    return { ms: (performance.now() - t) / 200, size: `${canvas.width}x${canvas.height}`, name: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '' };
  });
  console.log(`      ${card.ms.toFixed(2)} ms of graphics time per frame at ${card.size}, ${card.name}`);
  await page.context().close();
}

const only = process.argv.slice(2);
const run = async (f) => {
  if (only.length && !only.includes(f.name)) return;
  try { await f(); } catch (e) { report(false, f.name, e.message.split('\n')[0]); }
};
// The clipboard is shared by all pages, so the checks that use it take turns
const clipboard = async () => { for (const f of [naming, blocked, keysOnly]) await run(f); };
await Promise.all([clipboard(), ...[mouse, turning, keyboard, touch, panel, petting, ball, treats, toysByTouch, toysByKeys, tap, sleeping, friend, sheet, fits, flat, composing].map(run)]);
for (const c of browser.contexts()) await c.close();
await run(async function smooth() {
  await smoothness('desktop', DESKTOP, 1, 59);
  await smoothness('phone size, processor slowed 6 times', PHONE, 6, 50);
});
await browser.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
