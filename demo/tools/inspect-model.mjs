import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome' });
const p = await b.newPage();
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:5174/inspect/');
await p.waitForFunction(() => window.result, null, { timeout: 60000 });
console.log(JSON.stringify(await p.evaluate(() => window.result)));
await b.close();
