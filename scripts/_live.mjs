// TEMPORARY, never merged: the live site (old code) against this build (new code). Same words on every card? How fast, how many requests?
import { chromium } from 'playwright';
const SITES = { live: 'https://siweiwang.me', new: 'http://localhost:4321' };
const kinds = {
  weather: 'lat=37.741&lon=-119.578&name=Yosemite+Valley&from=2026-12-26&to=2026-12-28',
  flat: 'lat=41.05&lon=-73.54&name=Stamford&from=2026-12-27&to=2026-12-31',
  sky: 'lat=41.66&lon=-77.82&name=Cherry+Springs+State+Park&mode=sky&from=2027-01-03',
  race: 'lat=40.71&lon=-74.01&name=New+York&mode=race&from=2027-03-21&start=07:30&dist=half&goal=1:45:00',
  soon: 'lat=40.71&lon=-74.01&name=New+York&mode=race&from=2027-01-02&start=08:00&dist=10k',
  back: 'lat=37.741&lon=-119.578&name=Yosemite+Valley&from=2026-12-19&to=2026-12-22',
};
const words = {};
let turn = Number(process.env.N) % 2;
for (const [k, q] of Object.entries(kinds))
  for (const s of turn++ % 2 ? ['new', 'live'] : ['live', 'new']) {
    // a hung connection says nothing about our code: try again with a new browser
    for (let go = 0; go < 4; go++) {
      const b = await chromium.launch();
      const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/New_York' })).newPage();
      const t0 = Date.now();
      let asked = 0;
      let refused = 0;
      let hung = 0;
      const errs = [];
      p.on('pageerror', (e) => errs.push(String(e).slice(0, 150)));
      p.on('request', (r) => {
        if (/open-meteo/.test(r.url())) asked++;
      });
      p.on('response', (r) => {
        if (r.status() >= 400 && /open-meteo/.test(r.url())) refused++;
      });
      p.on('requestfailed', (r) => {
        if (/open-meteo/.test(r.url())) hung++;
      });
      let first = null;
      let done = null;
      try {
        await p.goto(`${SITES[s]}/forecast/?${q}&lang=zh#card`, { waitUntil: 'load', timeout: 30000 });
        await p.waitForFunction(() => document.querySelector('[data-card] svg'), null, { timeout: 25000 });
        first = Date.now() - t0;
        await p.waitForFunction(() => !document.querySelector('[data-save]').disabled, null, { timeout: 25000 });
        done = Date.now() - t0;
        (words[k] ??= {})[s] = await p.evaluate(() => [...document.querySelectorAll('[data-card] svg text')].map((t) => t.textContent).join('|'));
      } catch {}
      if (done && !hung) console.log(`TIME ${s} ${k} first ${first} done ${done} asked ${asked} refused ${refused} ${errs.join(' ')}`);
      await b.close();
      await new Promise((r) => setTimeout(r, 4000));
      if (done && !hung) break;
    }
  }
for (const [k, w] of Object.entries(words)) {
  const [a, c] = [w.live?.split('|') ?? [], w.new?.split('|') ?? []];
  const off = a.map((x, i) => (x === c[i] ? null : `${x} → ${c[i]}`)).filter(Boolean);
  console.log(`TIME words ${k}: ${a.length} on the live card, ${c.length} on the new one, ${off.length} differ ${off.slice(0, 6).join(' ; ')}`);
}
