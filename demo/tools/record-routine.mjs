// Records the automatic routine to MP4 with deterministic time steps:
// node tools/record-routine.mjs <url> <out.mp4> [seconds] [fps]
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const [url, out, secs = '52', fpsArg = '24'] = process.argv.slice(2);
const fps = +fpsArg, frames = Math.round(+secs * fps);
const dir = '/tmp/frames';
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });

const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(url + (url.includes('?') ? '&' : '?') + 'capture&auto');
await page.waitForFunction(() => window.demo, null, { timeout: 90000 });
await page.evaluate(() => { window.demo.cam.dist = 3.2; window.demo.cam.pitch = 0.22; });

const t0 = Date.now();
let falls = 0, prevMode = '';
for (let i = 0; i < frames; i++) {
  const st = await page.evaluate(([i, fps]) => {
    const t = i / fps;
    // Slow orbit so the body is seen from the front, side and back.
    window.demo.cam.yaw = Math.PI * 0.75 + 0.9 * Math.sin(t / 9);
    window.demo.tick(1 / fps);
    return window.demo.ctrl.mode;
  }, [i, fps]);
  if (st === 'fallen' && prevMode !== 'fallen') falls++;
  prevMode = st;
  await page.screenshot({ path: `${dir}/${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 82 });
  if (i % 120 === 0) console.log(`frame ${i}/${frames} ${((Date.now() - t0) / 1000).toFixed(0)}s mode=${st}`);
}
await browser.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${dir}/%05d.jpg`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-movflags', '+faststart', out]);
console.log(JSON.stringify({ out, frames, falls, errors }));
