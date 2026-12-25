// TEMPORARY, never merged: do connections to the weather service hang for an ordinary visitor, or only when pages are opened in a rush?
import { chromium } from 'playwright';
import { execSync, spawn } from 'node:child_process';
const N = Number(process.env.N);
const pace = N <= 3 ? 'visitor' : 'rush';
const SITE = 'https://siweiwang.me';
const dump = spawn('sudo', ['tcpdump', '-i', 'any', '-nn', '-s', '80', '-w', '/tmp/c.pcap', 'tcp port 443 and (host 144.76.198.166 or host 178.63.121.29 or net 167.114.0.0/16 or net 51.81.0.0/16)'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2000));
const b = await chromium.launch();
const Y = 'lat=37.741&lon=-119.578&name=Yosemite+Valley';
const kinds = {
  weather: `${Y}&from=2026-12-26&to=2026-12-28`,
  sky: 'lat=41.66&lon=-77.82&name=Cherry+Springs+State+Park&mode=sky&from=2027-01-03',
  race: 'lat=40.71&lon=-74.01&name=New+York&mode=race&from=2027-03-21&start=07:30&dist=half&goal=1:45:00',
  back: `${Y}&from=2026-12-19&to=2026-12-22`,
};
let ctx = null;
for (const round of [1, 2, 3])
  for (const [k, q] of Object.entries(kinds)) {
    if (!ctx || pace === 'rush') {
      await ctx?.close();
      ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/New_York' });
    }
    const p = await ctx.newPage();
    const t0 = Date.now();
    const bad = {};
    p.on('response', async (r) => {
      if (r.status() < 400 || !/open-meteo/.test(r.url())) return;
      const why = `${new URL(r.url()).host.split('.')[0]} ${((await r.text().catch(() => '')).match(/reason":"([^"]{0,60})/) ?? [])[1] ?? r.status()}`;
      bad[why] = (bad[why] ?? 0) + 1;
    });
    p.on('requestfailed', (r) => {
      if (!/open-meteo/.test(r.url())) return;
      const why = `${new URL(r.url()).host.split('.')[0]} ${r.failure()?.errorText}`;
      bad[why] = (bad[why] ?? 0) + 1;
    });
    let first = null;
    let done = null;
    try {
      await p.goto(`${SITE}/forecast/?${q}&lang=zh#card`, { waitUntil: 'load', timeout: 60000 });
      await p.waitForFunction(() => document.querySelector('[data-card] svg'), null, { timeout: 130000 });
      first = Date.now() - t0;
      await p.waitForFunction(() => !document.querySelector('[data-save]').disabled, null, { timeout: 130000 });
      done = Date.now() - t0;
    } catch {}
    console.log(`TIME ${pace} ${k}-${round} clock ${new Date(t0).toISOString().slice(11, 19)} first ${first} done ${done} ${JSON.stringify(bad)}`);
    await p.waitForTimeout(pace === 'rush' ? 500 : 6000);
    await p.close();
  }
await b.close();
execSync('sudo pkill tcpdump; sleep 1; sudo chmod a+r /tmp/c.pcap');
dump.unref();
// put the packets back together per connection, and print the ones where nothing came back for five seconds
const lines = execSync('tcpdump -nn -tt -r /tmp/c.pcap 2>/dev/null', { encoding: 'utf8', maxBuffer: 1 << 30 }).split('\n');
const flows = new Map();
for (const l of lines) {
  const m = l.match(/^(\d+\.\d+)\s+(?:\S+\s+(?:In|Out)\s+)?IP (\d+\.\d+\.\d+\.\d+)\.(\d+) > (\d+\.\d+\.\d+\.\d+)\.(\d+): Flags \[([^\]]*)\].*length (\d+)/);
  if (!m) continue;
  const out = m[5] === '443';
  const key = out ? `${m[4]} port ${m[3]}` : `${m[2]} port ${m[5]}`;
  if (!flows.has(key)) flows.set(key, []);
  flows.get(key).push({ t: Number(m[1]), out, flags: m[6], len: Number(m[7]) });
}
const servers = {};
let shown = 0;
for (const [key, ps] of flows) {
  const host = key.split(' ')[0];
  servers[host] = (servers[host] ?? 0) + 1;
  const synack = ps.find((x) => !x.out && x.flags.includes('S'));
  const hello = ps.find((x) => x.out && x.len > 0);
  const reply = ps.find((x) => !x.out && x.len > 0);
  const hung = !synack || (hello && (!reply || reply.t - hello.t > 5));
  if (!hung || shown++ >= 7) continue;
  const t0 = ps[0].t;
  console.log(`TIME hung ${key} began ${new Date(t0 * 1000).toISOString().slice(11, 19)} packets ${ps.length}: ` + ps.slice(0, 16).map((x) => `${(x.t - t0).toFixed(2)}${x.out ? '>' : '<'}${x.flags}${x.len}`).join(' '));
}
console.log(`TIME connections ${JSON.stringify(servers)} hung ${shown}`);
