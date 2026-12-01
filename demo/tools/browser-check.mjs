// Browser smoke test + screenshots: node tools/browser-check.mjs [url] [outDir]
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const url = process.argv[2] || 'http://localhost:4173/';
const out = process.argv[3] || '/tmp/shots';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/local/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(url);
await page.waitForFunction(() => window.demo, null, { timeout: 60000 });
const state = () => page.evaluate(() => ({ mode: window.demo.ctrl.mode, x: +window.demo.ctrl.com.x.toFixed(2), z: +window.demo.ctrl.com.z.toFixed(2), y: +window.demo.ctrl.com.y.toFixed(2), perf: document.getElementById('perf').textContent }));
const shot = async (name) => { await page.screenshot({ path: `${out}/${name}.png` }); console.log(name, JSON.stringify(await state())); };

await page.waitForTimeout(2500); await shot('01-stand');
await page.keyboard.down('KeyW'); await page.waitForTimeout(1800); await shot('02-walk');
await page.waitForTimeout(2500); await shot('03-walk-later');
await page.keyboard.down('KeyD'); await page.waitForTimeout(1500); await shot('04-turn');
await page.keyboard.up('KeyD'); await page.keyboard.up('KeyW');
await page.waitForFunction(() => window.demo.ctrl.mode === 'stand' && window.demo.ctrl.modeT > 0.5, null, { timeout: 60000 }); await shot('05-stopped');
await page.keyboard.press('Space');
let peak = 0;
for (let i = 0; i < 80; i++) {
  const s = await page.evaluate(() => ({ m: window.demo.ctrl.mode, y: window.demo.ctrl.state[0].pos.y }));
  if (s.m === 'flight' && s.y > peak) { peak = s.y; await page.screenshot({ path: `${out}/06-jump-air.png` }); }
  await page.waitForTimeout(40);
}
console.log('jump hips peak', peak.toFixed(2));
await page.waitForTimeout(2000); await shot('07-after-jump');
await page.keyboard.press('KeyF'); await page.waitForTimeout(250); await shot('08-shove');
await page.waitForTimeout(2500); await shot('09-after-shove');
console.log('errors', JSON.stringify(errors));
await browser.close();
