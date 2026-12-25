// TEMPORARY, never merged: the weather card's questions about the past, asked four ways. Seconds until the usual weather is in, and until everything is.
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const A = 'https://archive-api.open-meteo.com/v1/archive';
const P = 'https://previous-runs-api.open-meteo.com/v1/forecast';
let refused = 0;
let hung = 0;
async function get(url) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
      const j = await r.json();
      if (r.ok) return j;
      refused++;
      await nap(500 * 2 ** i);
    } catch {
      hung++;
    }
  }
  return null;
}
function lanes(n) {
  let running = 0;
  const waiting = [];
  return async (url) => {
    if (running >= n) await new Promise((go) => waiting.push(go));
    else running++;
    try {
      return await get(url);
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}
const spans = Array.from({ length: 20 }, (_, i) => ({ start: `${2025 - i}-12-17`, end: `${2026 - i}-01-09` }));
const seasons = [{ start: '2024-11-14', end: '2025-02-06' }, { start: '2025-11-14', end: '2026-02-06' }, { start: '2026-11-14', end: '2026-12-18' }];
const lead = ['precipitation', 'temperature_2m'].flatMap((v) => [1, 2, 3, 5, 7].map((d) => `${v}_previous_day${d}`)).join(',');
const url = (api, [lat, lon], ask, ss) => `${api}?latitude=${ss.map(() => lat)}&longitude=${ss.map(() => lon)}&timezone=auto&${ask}&start_date=${ss.map((s) => s.start)}&end_date=${ss.map((s) => s.end)}`;
const cut = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));
const NORMAL = 'models=era5&hourly=temperature_2m,dew_point_2m,precipitation,snowfall';
const TRUTH = 'models=era5&hourly=precipitation,temperature_2m';
const MODELS = ['ecmwf_aifs025_single', 'ecmwf_ifs025', 'gfs_seamless'];
const way = (years, together, nA, nP) => async (at) => {
  const a = lanes(nA);
  const p = nP ? lanes(nP) : a;
  const t0 = Date.now();
  let usual = 0;
  const normals = Promise.all(cut(spans, years).map((ss) => a(url(A, at, NORMAL, ss)))).then(() => (usual = Date.now() - t0));
  const past = Promise.all([...MODELS.flatMap((m) => cut(seasons, together).map((ss) => p(url(P, at, `models=${m}&hourly=${lead}`, ss)))), ...cut(seasons, together).map((ss) => a(url(A, at, TRUTH, ss)))]);
  await Promise.all([normals, past]);
  return [usual, Date.now() - t0];
};
const ways = {
  'old: one by one, 3+3 lanes': way(1, 1, 3, 3),
  'new: 5 years, 3 seasons, 4 lanes': way(5, 3, 4),
  '5 years, seasons apart, 4 lanes': way(5, 1, 4),
  '5 years, 3 seasons, 5 lanes': way(5, 3, 5),
};
const places = [[37.74, -119.58], [41.05, -73.54], [47.61, -122.33], [39.74, -104.99], [44.98, -93.27], [33.45, -112.07]];
const N = Number(process.env.N);
await get(url(A, [40, -75], TRUTH, seasons.slice(0, 1)));
await get(url(P, [40, -75], `models=gfs_seamless&hourly=${lead}`, seasons.slice(0, 1)));
const names = Object.keys(ways);
for (let k = 0; k < 8; k++) {
  const name = names[(k + N) % 4];
  const at = places[(k + (k >> 2) + N) % 6];
  refused = hung = 0;
  const [usual, all] = await ways[name](at);
  if (!hung) console.log(`TIME way ${name} | usual ${usual} all ${all} refused ${refused}`);
  await nap(14000);
}
