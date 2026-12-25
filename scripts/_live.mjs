// TEMPORARY, never merged: where does a card's waiting time go? One line per Open-Meteo request.
import { chromium, devices } from 'playwright';
const SITE = 'https://siweiwang.me';
const b = await chromium.launch();
async function open(name, path, { settle = 0 } = {}) {
  const ctx = await b.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined, timezoneId: 'America/New_York' });
  const p = await ctx.newPage(); const t0 = Date.now(); const rows = []; const seen = new Map();
  p.on('request', (r) => { if (/open-meteo/.test(r.url())) seen.set(r, Date.now() - t0); });
  const row = (r, how) => { if (!seen.has(r)) return; const u = new URL(r.url()); const t = r.timing(); rows.push({ at: seen.get(r), end: Date.now() - t0, host: u.host.split('.')[0], q: (u.searchParams.get('start_date') ?? '') + (u.searchParams.get('models') ? ' ' + u.searchParams.get('models').slice(0, 12) : ''), conn: Math.round(t.connectEnd - t.connectStart), wait: Math.round(t.responseStart - t.requestStart), how }); };
  p.on('requestfinished', async (r) => { const s = await r.response().catch(() => null); row(r, s ? String(s.status()) : '?'); });
  p.on('requestfailed', (r) => row(r, 'FAILED ' + (r.failure()?.errorText ?? '')));
  let first = null, done = null;
  try {
    await p.goto(SITE + path, { waitUntil: 'load', timeout: 60000 });
    await p.waitForFunction(() => document.querySelector('[data-card] svg'), null, { timeout: 130000 }); first = Date.now() - t0;
    await p.waitForFunction(() => !document.querySelector('[data-save]').disabled, null, { timeout: 130000 }); done = Date.now() - t0;
  } catch (e) { console.log(`TIME ${name} FAILED ${String(e).slice(0, 200)}`); }
  if (settle) await p.waitForTimeout(settle);
  const open = [...seen.keys()].length - rows.length;
  console.log(`TIME ${name} first ${first} done ${done} requests ${seen.size} still-open ${open}`);
  for (const r of rows.sort((a, c) => a.at - c.at)) console.log(`TIME   ${name} at ${String(r.at).padStart(6)} end ${String(r.end).padStart(6)} conn ${String(r.conn).padStart(5)} wait ${String(r.wait).padStart(6)} ${r.how} ${r.host} ${r.q}`);
  await ctx.close();
}
const race = (lat, lon, name, date) => `/forecast/?lat=${lat}&lon=${lon}&name=${name}&mode=race&from=${date}&start=07:30&dist=half&goal=1:45:00&lang=zh#card`;
await open('A-race-nyc', race(40.71, -74.01, 'New+York', '2027-03-21'));
await open('B-race-boston', race(42.36, -71.06, 'Boston', '2027-05-30'));
await open('C-race-seattle', race(47.61, -122.33, 'Seattle', '2027-06-20'), { settle: 8000 });
await open('D-sky', '/forecast/?lat=41.66&lon=-77.82&name=Cherry+Springs+State+Park&mode=sky&from=2027-01-03&lang=zh#card');
await open('E-race-nyc-again', race(40.71, -74.01, 'New+York', '2027-03-21'));
await b.close();
