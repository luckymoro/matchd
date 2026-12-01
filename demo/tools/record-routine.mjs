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
await page.evaluate(() => {
  window.demo.cam.dist = 3.0; window.demo.cam.pitch = 0.2;
  // Video framing: hide the panels, show one caption with the current step.
  for (const id of ['hud', 'muscles', 'help']) document.getElementById(id).style.display = 'none';
  const cap = document.createElement('div');
  cap.id = 'caption';
  cap.style.cssText = 'position:fixed;left:16px;top:14px;color:#fff;font:600 20px system-ui;text-shadow:0 1px 4px #000;';
  document.body.appendChild(cap);
});

const t0 = Date.now();
let falls = 0, prevMode = '';
for (let i = 0; i < frames; i++) {
  const st = await page.evaluate(([i, fps]) => {
    const t = i / fps;
    // Front three-quarter view that slowly swings around the character.
    const d = window.demo;
    d.cam.yaw = d.ctrl.heading + 0.75 * Math.sin(t / 7) + 0.35;
    d.tick(1 / fps);
    const over = Math.max(...d.ragdoll.jointReport().map((j) => j.over));
    document.getElementById('caption').innerHTML = `${d.auto.label}<br><span style="font-weight:400;font-size:14px">Jolt physics · muscles only · joint-limit overshoot ${over.toFixed(1)}°</span>`;
    return d.ctrl.mode;
  }, [i, fps]);
  if (st === 'fallen' && prevMode !== 'fallen') falls++;
  prevMode = st;
  await page.screenshot({ path: `${dir}/${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 82 });
  if (i % 120 === 0) console.log(`frame ${i}/${frames} ${((Date.now() - t0) / 1000).toFixed(0)}s mode=${st}`);
}
await browser.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${dir}/%05d.jpg`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-movflags', '+faststart', out]);
console.log(JSON.stringify({ out, frames, falls, errors }));
