// TEMPORARY, never merged: after one page load, does the weather service keep new connections waiting, for any client?
import { chromium } from 'playwright';
import { execSync, exec, spawn } from 'node:child_process';
const N = Number(process.env.N);
const dump = spawn('sudo', ['tcpdump', '-i', 'any', '-nn', '-s', '80', '-w', '/tmp/c.pcap', 'tcp port 443 and (host 144.76.198.166 or host 178.63.121.29 or net 167.114.0.0/16 or net 51.81.0.0/16)'], { stdio: 'ignore' });
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
await nap(2000);
const T0 = Date.now();
const at = () => ((Date.now() - T0) / 1000).toFixed(0).padStart(4);
const Y = 'lat=37.741&lon=-119.578&name=Yosemite+Valley&from=2026-12-26&to=2026-12-28';
async function visit(label) {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/New_York' })).newPage();
  const t0 = Date.now();
  const failed = {};
  p.on('requestfailed', (r) => {
    if (!/open-meteo/.test(r.url())) return;
    const why = `${new URL(r.url()).host.split('.')[0]} ${r.failure()?.errorText}`;
    failed[why] = (failed[why] ?? 0) + 1;
  });
  let first = null;
  let done = null;
  try {
    await p.goto(`https://siweiwang.me/forecast/?${Y}&lang=zh#card`, { waitUntil: 'load', timeout: 60000 });
    await p.waitForFunction(() => document.querySelector('[data-card] svg'), null, { timeout: 100000 });
    first = Date.now() - t0;
    await p.waitForFunction(() => !document.querySelector('[data-save]').disabled, null, { timeout: 100000 });
    done = Date.now() - t0;
  } catch {}
  console.log(`TIME ${N} ${at()} s ${label} first ${first} done ${done} ${JSON.stringify(failed)}`);
  await b.close();
}
const URLS = {
  archive: 'https://archive-api.open-meteo.com/v1/archive?latitude=40.7&longitude=-74&daily=precipitation_sum&start_date=2020-01-01&end_date=2020-01-02',
  ensemble: 'https://ensemble-api.open-meteo.com/v1/ensemble?latitude=40.7&longitude=-74&daily=precipitation_sum&models=gfs025&forecast_days=1',
};
// one plain request on a connection of its own: seconds until connected, until the handshake is over, until the answer starts
const plain = (name) =>
  new Promise((r) => exec(`curl -s -o /dev/null -m 40 -w '%{http_code} %{time_connect} %{time_appconnect} %{time_starttransfer}' '${URLS[name]}'`, (_, out) => r(`${name} ${out}`)));
async function probes(label, seconds) {
  const end = Date.now() + seconds * 1000;
  const slow = [];
  let n = 0;
  while (Date.now() < end) {
    const started = at();
    const got = await Promise.all([plain('archive'), plain('ensemble')]);
    n += got.length;
    for (const g of got) if (Number(g.split(' ')[4]) > 2 || !/ 200 /.test(g)) slow.push(`${started}s ${g}`);
    await nap(3000);
  }
  console.log(`TIME ${N} ${at()} s ${label}: ${n} plain requests, slow or refused: ${slow.length ? slow.join(' | ') : 'none'}`);
}
await probes('plain requests before any page', 15);
if (N <= 4) await visit('page 1');
await probes(N <= 4 ? 'plain requests after page 1' : 'plain requests, no page yet', 60);
await visit('page 2');
await visit('page 3');
await probes('plain requests at the end', 20);
execSync('sudo pkill tcpdump; sleep 1; sudo chmod a+r /tmp/c.pcap');
dump.unref();
// connections that the client gave up on after about half a minute
const flows = new Map();
for (const l of execSync('tcpdump -nn -tt -r /tmp/c.pcap 2>/dev/null', { encoding: 'utf8', maxBuffer: 1 << 30 }).split('\n')) {
  const m = l.match(/^(\d+\.\d+)\s+(?:\S+\s+(?:In|Out)\s+)?IP (\d+\.\d+\.\d+\.\d+)\.(\d+) > (\d+\.\d+\.\d+\.\d+)\.(\d+): Flags \[([^\]]*)\].*length (\d+)/);
  if (!m) continue;
  const out = m[5] === '443';
  const key = out ? `${m[4]}:${m[3]}` : `${m[2]}:${m[5]}`;
  if (!flows.has(key)) flows.set(key, []);
  flows.get(key).push({ t: Number(m[1]), out, flags: m[6], len: Number(m[7]) });
}
let shown = 0;
const seconds = [];
for (const [key, ps] of flows) {
  const t0 = ps[0].t;
  const bytesIn = ps.filter((x) => !x.out).reduce((a, x) => a + x.len, 0);
  const life = ps[ps.length - 1].t - t0;
  if (life < 20 || bytesIn > 20000) continue;
  seconds.push(life.toFixed(0));
  if (shown++ < 5) console.log(`TIME ${N} stuck ${key} began ${(t0 - T0 / 1000).toFixed(0)}s, ${bytesIn} bytes in: ` + ps.slice(0, 24).map((x) => `${(x.t - t0).toFixed(2)}${x.out ? '>' : '<'}${x.flags}${x.len}`).join(' '));
}
console.log(`TIME ${N} connections ${flows.size}, stuck ${shown} (${seconds.join(', ')} s)`);
