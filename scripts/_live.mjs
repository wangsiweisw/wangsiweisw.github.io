// TEMPORARY, never merged: open shared links on the live site, again and again in one browser: does the whole page follow?
import { chromium } from 'playwright';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/New_York' });
const places = [['Denver', 39.739, -104.985], ['Tromsø', 69.65, 18.96], ['Yosemite Valley', 37.741, -119.578], ['Suva', -18.14, 178.44], ['Stamford', 41.05, -73.54]];
let good = 0;
let bad = 0;
for (let round = 0; round < 4; round++)
  for (const [name, lat, lon] of places) {
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
    await p.goto(`https://siweiwang.me/forecast/?lat=${lat}&lon=${lon}&name=${encodeURIComponent(name)}&lang=zh#card`, { waitUntil: 'load' });
    await p.waitForFunction(() => document.querySelector('[data-chart] svg') && document.querySelector('[data-card] svg'), null, { timeout: 40000 }).catch(() => {});
    const s = await p.evaluate(() => {
      const q = (x) => document.querySelector(x);
      return { chart: q('forecast-lab').city?.name, map: q('forecast-map').city?.name, scores: q('forecast-verify').city?.name, card: q('forecast-card').place?.name, drawn: !!q('[data-chart] svg'), cardDrawn: !!q('[data-card] svg'), says: q('[data-chart] svg') ? '' : q('[data-chart]').textContent.trim() };
    });
    const ok = [s.chart, s.map, s.scores, s.card].every((x) => x === name) && s.drawn && s.cardDrawn && !errs.length;
    ok ? good++ : bad++;
    if (!ok) console.log(`TIME link ${name} round ${round} ${JSON.stringify(s)} ${errs.join(' ')}`);
    await p.close();
    await new Promise((r) => setTimeout(r, 2500));
  }
console.log(`TIME links that took the whole page along: ${good} of ${good + bad}`);
await b.close();
