// TEMPORARY, never merged: open the live site like a phone would, say what it shows, and print a few pictures into the log
import { chromium, devices } from 'playwright';
const SITE = 'https://siweiwang.me';
const b = await chromium.launch();
const Y = 'lat=37.741&lon=-119.578&name=Yosemite+Valley&detail=California%2C+United+States';
const D = 'lat=39.739&lon=-104.985&name=Denver&detail=Colorado%2C+United+States';
const print = (name, jpg) => { const s = jpg.toString('base64'); for (let i = 0; i * 3000 < s.length; i++) console.log(`JPG ${name} ${String(i).padStart(4, '0')} ${s.slice(i * 3000, (i + 1) * 3000)}`); };
let shared = null;
async function open(name, path, job, zone = 'America/New_York') {
  const ctx = (shared ??= await b.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined, timezoneId: 'America/New_York', deviceScaleFactor: 2 }));
  const p = await ctx.newPage(); const errs = []; const hosts = {};
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  p.on('response', async (r) => { const u = new URL(r.url()); hosts[u.host] = (hosts[u.host] ?? 0) + 1; if (r.status() >= 400) errs.push(`${r.status()} ${u.host}${u.pathname} ${r.status() === 429 ? (await r.text().catch(() => '')).slice(0, 120) : ''}`); });
  await p.addInitScript(() => { try { localStorage.setItem('theme', 'light'); } catch {} });
  const t0 = Date.now();
  try {
    await p.goto(SITE + path, { waitUntil: 'load', timeout: 60000 });
    const info = await job(p, () => Date.now() - t0);
    const sideways = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    console.log(`LIVE ${name} ${JSON.stringify({ ...info, sideways })} requests ${JSON.stringify(hosts)} ${errs.length ? 'ERRORS ' + JSON.stringify([...new Set(errs)].slice(0, 5)) : 'no errors'}`);
  } catch (e) { console.log(`LIVE ${name} FAILED ${String(e).slice(0, 300)} ${JSON.stringify(errs.slice(0, 5))}`); }
  await p.close();
}
const card = (name, shoot = false) => async (p, ms) => {
  await p.waitForFunction(() => document.querySelector('[data-card] svg'), null, { timeout: 100000 }); const first = ms();
  await p.waitForFunction(() => !document.querySelector('[data-save]').disabled, null, { timeout: 100000 }); const done = ms();
  if (shoot) print(name, await p.locator('forecast-card').screenshot({ type: 'jpeg', quality: 55 }));
  return { mode: await p.locator('[data-mode][aria-pressed=true]').innerText(), says: await p.locator('[data-card] svg').getAttribute('aria-label'), note: await p.locator('[data-note]').innerText(), firstMs: first, doneMs: done };
};
const map = (name) => async (p, ms) => {
  await p.locator('forecast-map').scrollIntoViewIfNeeded(); await p.waitForFunction(() => document.querySelector('forecast-map [data-run]').textContent && !document.querySelector('forecast-map [data-map-status]').textContent, null, { timeout: 60000 }); const t = ms();
  const layers = await p.locator('forecast-map [data-layer]:not([hidden])').allInnerTexts(); const run = await p.locator('forecast-map [data-run]').innerText();
  const times = {}; for (const l of ['cloud', 'stars', 'z500', 'total', 'precip']) { const t1 = Date.now(); await p.locator(`forecast-map [data-layer=${l}]`).tap(); await p.waitForTimeout(100); await p.waitForFunction(() => !document.querySelector('forecast-map [data-map-status]').textContent, null, { timeout: 30000 }); times[l] = Date.now() - t1; }
  await p.locator('forecast-map [data-isobars]').check(); await p.evaluate(() => { const s = document.querySelector('forecast-map [data-time]'); s.value = '8'; s.dispatchEvent(new Event('input')); }); await p.waitForTimeout(2500);
  print(name, await p.locator('forecast-map').screenshot({ type: 'jpeg', quality: 60 }));
  return { layers: layers.length, run, clock: await p.locator('forecast-map [data-time-label]').innerText(), mapMs: t, layerMs: times };
};
const page = (name) => async (p) => { await p.waitForTimeout(1500); print(name, await p.screenshot({ type: 'jpeg', quality: 50, fullPage: false })); return { title: await p.title(), links: await p.locator('.nav-links a').allInnerTexts(), broken: await p.evaluate(() => [...document.images].filter((i) => i.complete && !i.naturalWidth).length) }; };
await open('home', '/', page('home')); await open('blog', '/blog/', page('blog')); await open('post', '/blog/xiaohongshu-claude-zh/', page('post')); await open('rss', '/rss.xml', async (p) => ({ ok: (await p.content()).includes('xiaohongshu') }));
await open('weather', `/forecast/?${Y}&from=2026-12-26&to=2026-12-28&lang=zh#card`, card('live-weather', true));
await open('sky', `/forecast/?lat=41.66&lon=-77.82&name=Cherry+Springs+State+Park&detail=Pennsylvania&mode=sky&from=2027-01-03&lang=zh#card`, card('live-sky', true));
await open('race', `/forecast/?lat=40.71&lon=-74.01&name=New+York&mode=race&from=2027-03-21&start=07:30&dist=half&goal=1:45:00&lang=zh#card`, card('live-race', true));
await open('back', `/forecast/?${Y}&from=2026-12-19&to=2026-12-22&lang=zh#card`, card('live-back', true));
await open('map-denver', `/forecast/?${D}#card`, map('live-map'), 'America/Denver');
await open('map-yosemite', `/forecast/?${Y}#card`, map('live-map2'), 'America/Los_Angeles');
await b.close();
