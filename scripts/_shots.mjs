// TEMPORARY (this pull request only): photograph the built pages and print the pictures into the log
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.xml': 'application/xml', '.ico': 'image/x-icon' };
const srv = createServer((q, r) => { let f = join('dist', decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html'); if (!existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f)); }).listen(4400);
const b = await chromium.launch();
const shots = [
  ['home-phone', '/', 390, {}], ['home-wide', '/', 1200, {}], ['home-dark', '/', 390, { dark: true }],
  ['blog-phone', '/blog/', 390, {}], ['post-en', '/blog/xiaohongshu-claude/', 390, { clip: 2600 }], ['post-zh', '/blog/xiaohongshu-claude-zh/', 390, { clip: 2600 }], ['post-wide', '/blog/xiaohongshu-claude/', 1200, { clip: 1500 }],
  ['fc-weather', '/forecast/?lat=37.741&lon=-119.578&name=Yosemite+Valley&detail=California%2C+United+States&from=2026-12-26&to=2026-12-28&lang=zh#card', 390, { wait: 25000, card: true }],
  ['fc-sky', '/forecast/?lat=41.66&lon=-77.82&name=Cherry+Springs+State+Park&detail=Pennsylvania&mode=sky&from=2027-01-03&lang=zh#card', 390, { wait: 25000, card: true }],
  ['fc-race', '/forecast/?lat=40.71&lon=-74.01&name=New+York&mode=race&from=2027-03-21&start=07:30&dist=half&goal=1:45:00#card', 390, { wait: 20000, card: true }],
  ['fc-back', '/forecast/?lat=40.71&lon=-74.01&name=New+York&mode=back&from=2026-01-24&to=2026-01-26&lang=zh#card', 390, { wait: 15000, card: true }],
];
for (const [name, path, width, o] of shots) {
  const ctx = await b.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1, colorScheme: o.dark ? 'dark' : 'light', timezoneId: 'America/New_York' });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 160))); p.on('response', (r) => r.status() >= 400 && errs.push(`${r.status()} ${r.url().slice(0, 120)}`));
  if (!o.dark) await p.addInitScript(() => localStorage.setItem('theme', 'light'));
  await p.goto(`http://localhost:4400${path}`, { waitUntil: 'load' }); await p.waitForTimeout(o.wait ?? 1500);
  if (!o.card) { await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); }); await p.waitForTimeout(1500); }
  const info = await p.evaluate(() => ({ title: document.title, lang: document.documentElement.lang, h: document.documentElement.scrollHeight, sideways: document.documentElement.scrollWidth - innerWidth, imgs: [...document.images].filter((i) => !i.complete || !i.naturalWidth).length, card: document.querySelector('[data-card] svg')?.getAttribute('aria-label') ?? document.querySelector('[data-card]')?.textContent, js: performance.getEntriesByType('resource').filter((r) => /\.js/.test(r.name)).reduce((a, r) => a + r.encodedBodySize, 0) }));
  const jpg = o.card ? await p.locator('forecast-card').screenshot({ type: 'jpeg', quality: 60 }) : await p.screenshot({ type: 'jpeg', quality: 60, ...(o.clip ? { clip: { x: 0, y: 0, width, height: o.clip } } : {}), fullPage: true });
  console.log(`PAGE ${name} ${JSON.stringify(info)} ${errs.length ? 'ERRORS ' + JSON.stringify(errs.slice(0, 4)) : 'no errors'}`);
  const s = jpg.toString('base64'); for (let i = 0; i * 3000 < s.length; i++) console.log(`JPG ${name} ${String(i).padStart(4, '0')} ${s.slice(i * 3000, (i + 1) * 3000)}`);
  await ctx.close();
}
console.log('sitemap', (readFileSync('dist/sitemap-0.xml', 'utf8').match(/<loc>[^<]*blog[^<]*/g) ?? []).join(' '), '| rss items', (readFileSync('dist/rss.xml', 'utf8').match(/<item>/g) ?? []).length, '| nav has blog', /href="\/blog/.test(readFileSync('dist/index.html', 'utf8')));
await b.close(); srv.close();
