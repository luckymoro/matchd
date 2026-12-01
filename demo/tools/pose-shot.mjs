// Screenshot helper: node tools/pose-shot.mjs <url> <out.png> [both] [seconds] [yaw]
import { chromium } from 'playwright-core';
const [url, out, mode, secs, yaw] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1100, height: 800 } });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto(url);
await p.waitForFunction(() => window.demo, null, { timeout: 30000 }).catch(async (e) => { console.log('TIMEOUT', JSON.stringify(errs)); await b.close(); process.exit(1); });
if (mode === 'both') await p.evaluate(() => { document.getElementById('colliders').checked = true; document.getElementById('both').checked = true; });
await p.evaluate((y) => { window.demo.cam.yaw = y; window.demo.cam.dist = 2.6; }, +(yaw ?? Math.PI));
await p.waitForTimeout(+(secs || 1.5) * 1000);
await p.screenshot({ path: out });
console.log(JSON.stringify({ mode: await p.evaluate(() => window.demo.ctrl.mode), errs }));
await b.close();
