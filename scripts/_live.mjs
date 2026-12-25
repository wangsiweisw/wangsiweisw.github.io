// TEMPORARY, never merged: does Open-Meteo take several date ranges in one request, with the same answer, and is it quicker?
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  for (let i = 0; i < 4; i++) {
    try {
      const t0 = Date.now();
      const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
      const j = await r.json();
      return { status: r.status, j, ms: Date.now() - t0 };
    } catch (e) {
      console.log('TIME retry ' + String(e).slice(0, 80));
    }
  }
  return { status: 0, j: null, ms: 0 };
}
async function lanes(urls, n) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < urls.length) { const k = i++; out[k] = await get(urls[k]); } }));
  return out;
}
const years = Array.from({ length: 20 }, (_, i) => 2025 - i);
const A = 'https://archive-api.open-meteo.com/v1/archive';
const V = 'temperature_2m,dew_point_2m,precipitation,wind_speed_10m,cloud_cover';
const tail = `&timezone=auto&models=era5&hourly=${V}`;
const one = (lat, lon, y) => `${A}?latitude=${lat}&longitude=${lon}${tail}&start_date=${y}-03-17&end_date=${y}-03-25`;
const many = (lat, lon, ys, repeat) => `${A}?latitude=${(repeat ? ys.map(() => lat) : [lat]).join(',')}&longitude=${(repeat ? ys.map(() => lon) : [lon]).join(',')}${tail}&start_date=${ys.map((y) => `${y}-03-17`).join(',')}&end_date=${ys.map((y) => `${y}-03-25`).join(',')}`;
await get(one(40.7, -74, 2020)); // warm the connection
for (const [name, repeat] of [['one place, many dates', false], ['place repeated, many dates', true]]) {
  const r = await get(many(41.05, -73.54, years.slice(0, 3), repeat));
  console.log(`TIME ${name}: ${r.status} ${r.ms} ms ${Array.isArray(r.j) ? `array of ${r.j.length}, starts ${r.j.map((x) => x.hourly?.time?.[0]).join(' ')}, hours ${r.j.map((x) => x.hourly?.time?.length).join(' ')}` : JSON.stringify(r.j).slice(0, 220)}`);
}
// a place nobody asked about before each time, so neither way profits from a warm cache
let same = 0;
let differ = 0;
for (const [k, [lat, lon]] of [[44.98, -93.27], [35.47, -97.52], [47.61, -122.33], [33.45, -112.07]].entries()) {
  const ways = { 'apart, 4 at a time': async () => (await lanes(years.map((y) => one(lat, lon, y)), 4)).map((x) => x.j), '4 requests of 5': async () => (await lanes([0, 5, 10, 15].map((s) => many(lat, lon, years.slice(s, s + 5), true)), 4)).flatMap((x) => x.j), '2 requests of 10': async () => (await lanes([0, 10].map((s) => many(lat, lon, years.slice(s, s + 10), true)), 2)).flatMap((x) => x.j) };
  const order = Object.keys(ways);
  const got = {};
  for (let i = 0; i < 3; i++) {
    const w = order[(i + k) % 3];
    const t0 = Date.now();
    got[w] = await ways[w]();
    console.log(`TIME place ${k} ${w}: ${Date.now() - t0} ms, ${got[w].filter((x) => x?.hourly).length} years`);
    await nap(1500);
  }
  const base = got['apart, 4 at a time'];
  for (const w of order.slice(1)) got[w].forEach((x, i) => (JSON.stringify([x?.hourly, x?.utc_offset_seconds, x?.timezone, x?.elevation]) === JSON.stringify([base[i]?.hourly, base[i]?.utc_offset_seconds, base[i]?.timezone, base[i]?.elevation]) ? same++ : differ++));
}
console.log(`TIME years that came out identical ${same}, different ${differ}`);
// past forecasts: three seasons of one model
const P = 'https://previous-runs-api.open-meteo.com/v1/forecast';
const lead = [1, 2, 3, 5, 7].flatMap((d) => [`precipitation_previous_day${d}`, `temperature_2m_previous_day${d}`]).join(',');
const seasons = [['2026-11-14', '2026-12-18'], ['2025-11-14', '2026-02-06'], ['2024-11-14', '2025-02-06']];
const pOne = (m, s) => `${P}?latitude=39.327&longitude=-120.183&timezone=auto&models=${m}&hourly=${lead}&start_date=${s[0]}&end_date=${s[1]}`;
const pMany = (m) => `${P}?latitude=39.327,39.327,39.327&longitude=-120.183,-120.183,-120.183&timezone=auto&models=${m}&hourly=${lead}&start_date=${seasons.map((s) => s[0]).join(',')}&end_date=${seasons.map((s) => s[1]).join(',')}`;
for (const m of ['ecmwf_ifs025', 'gfs_seamless', 'ecmwf_aifs025_single']) {
  let t0 = Date.now();
  const a = await lanes(seasons.map((s) => pOne(m, s)), 3);
  const t1 = Date.now() - t0;
  t0 = Date.now();
  const b = await get(pMany(m));
  console.log(`TIME past forecasts ${m}: apart ${t1} ms ${a.map((x) => x.status)}, together ${Date.now() - t0} ms ${b.status} ${Array.isArray(b.j) ? `array of ${b.j.length} same ${b.j.map((x, i) => JSON.stringify(x.hourly) === JSON.stringify(a[i].j?.hourly))}` : JSON.stringify(b.j).slice(0, 200)}`);
}
