// TEMPORARY, never merged: where does a card's waiting time go? Old code (the live site) and new code (this build), turn about.
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
const sh = (c) => {
  try {
    return execSync(c, { encoding: 'utf8', timeout: 100000 }).trim();
  } catch (e) {
    return 'ERR ' + String(e.stdout ?? '').trim() + String(e.message).slice(0, 100);
  }
};
for (const h of ['archive-api', 'ensemble-api', 'previous-runs-api', 'api'])
  console.log(`TIME dns ${h} ${sh(`getent ahosts ${h}.open-meteo.com | awk '{print $1}' | sort -u | tr '\\n' ' '`)}`);
const SITES = { live: 'https://siweiwang.me', new: 'http://localhost:4321' };
const b = await chromium.launch();
async function open(name, path) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/New_York' });
  const p = await ctx.newPage();
  const t0 = Date.now();
  const rows = [];
  const seen = new Map();
  let bad = 0;
  p.on('request', (r) => {
    if (/open-meteo\.com/.test(new URL(r.url()).host)) seen.set(r, Date.now() - t0);
  });
  const row = (r, how, addr = '') => {
    if (!seen.has(r)) return;
    const u = new URL(r.url());
    const t = r.timing();
    rows.push({
      at: seen.get(r),
      end: Date.now() - t0,
      host: u.host.split('.')[0],
      q: (u.searchParams.get('start_date') ?? '') + ' ' + (u.searchParams.get('models') ?? '').slice(0, 14),
      dns: Math.round(t.domainLookupEnd - t.domainLookupStart),
      conn: Math.round(t.connectEnd - t.connectStart),
      wait: Math.round(t.responseStart - t.requestStart),
      how,
      addr,
    });
  };
  p.on('response', (r) => {
    if (r.status() >= 400) bad++;
  });
  p.on('requestfinished', async (r) => {
    const s = await r.response().catch(() => null);
    const a = await s?.serverAddr().catch(() => null);
    row(r, s ? String(s.status()) : '?', a ? a.ipAddress : '');
  });
  p.on('requestfailed', (r) => row(r, 'FAILED ' + (r.failure()?.errorText ?? '')));
  let first = null;
  let done = null;
  try {
    await p.goto(path, { waitUntil: 'load', timeout: 60000 });
    await p.waitForFunction(() => document.querySelector('[data-card] svg'), null, { timeout: 130000 });
    first = Date.now() - t0;
    await p.waitForFunction(() => !document.querySelector('[data-save]').disabled, null, { timeout: 130000 });
    done = Date.now() - t0;
  } catch (e) {
    console.log(`TIME ${name} FAILED ${String(e).slice(0, 200)}`);
  }
  await p.waitForTimeout(1000);
  const by = {};
  for (const r of rows) (by[r.host] ??= new Set()).add(r.addr);
  const servers = Object.entries(by).map(([h, s]) => h + '=' + [...s].join('/')).join(' ');
  console.log(`TIME ${name.padEnd(14)} first ${String(first).padStart(6)} done ${String(done).padStart(6)} requests ${seen.size} refused ${bad} unanswered ${seen.size - rows.length} servers ${servers}`);
  const odd = rows.filter((r) => r.end - r.at > 4000 || !/^200/.test(r.how)).sort((a, c) => a.at - c.at);
  for (const r of odd.slice(0, 14)) console.log(`TIME   ${name} at ${r.at} end ${r.end} dns ${r.dns} conn ${r.conn} wait ${r.wait} ${r.how} ${r.host} ${r.q} ${r.addr}`);
  await ctx.close();
}
const Y = 'lat=37.741&lon=-119.578&name=Yosemite+Valley';
const kinds = {
  weather: `${Y}&from=2026-12-26&to=2026-12-28`,
  sky: 'lat=41.66&lon=-77.82&name=Cherry+Springs+State+Park&mode=sky&from=2027-01-03',
  race: 'lat=40.71&lon=-74.01&name=New+York&mode=race&from=2027-03-21&start=07:30&dist=half&goal=1:45:00',
  back: `${Y}&from=2026-12-19&to=2026-12-22`,
};
for (const round of [1, 2])
  for (const [k, q] of Object.entries(kinds))
    for (const [s, site] of Object.entries(SITES)) await open(`${s}-${k}-${round}`, `${site}/forecast/?${q}&lang=zh#card`);
await b.close();
