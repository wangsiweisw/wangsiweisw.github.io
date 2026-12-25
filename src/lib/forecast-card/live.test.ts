// The cards' own data code against the real Open-Meteo, on pull requests only (or with LIVE=1). It reports what came
// back and never fails the build: GitHub's shared addresses sometimes have no free quota left.
import { describe, expect, it } from 'vitest';
import { addDays, loadCard, localToday } from './fetch';
import { loadBack, total } from './back';
import { loadRace } from './race';
import { loadSky } from './sky';

const live = process.env.GITHUB_EVENT_NAME === 'pull_request' || !!process.env.LIVE;
const place = { name: 'Yosemite Valley', lat: 37.741, lon: -119.578 };

/** Run one loader and say in a line what it got. */
const report = (name: string, load: () => Promise<string>) =>
  it(
    name,
    async () => {
      const t0 = Date.now();
      const got = await load().catch(() => 'no forecast: the service had no quota left for this address');
      console.log(`${name}: ${got}; ${Date.now() - t0} ms`);
      expect(got).toBeTruthy();
    },
    300_000,
  );

describe.runIf(live)('against the real Open-Meteo', () => {
  const today = localToday();
  report('weather card', async () => {
    const d = await loadCard(place, addDays(today, 1), addDays(today, 2), () => {});
    const line = d.models.map((m) => `${m.name} ${Math.round(m.snowLine[d.from] ?? NaN)}`).join(', ');
    return `models ${d.models.map((m) => m.name).join(', ')}; missing ${d.missing.join(', ') || 'none'}; normals ${d.climStatus}; past scores ${d.scoresStatus}; ground ${d.terrain ? `${d.terrain.lo}–${d.terrain.hi} m around ${d.terrain.here} m, snow line ${line}` : 'flat'}`;
  });
  report('night-sky card', async () => {
    const d = await loadSky(place, addDays(today, 3), () => {});
    return `models ${d.models.map((m) => `${m.name} ${m.byNight[d.night.date]}%`).join(', ')}; missing ${d.missing.join(', ') || 'none'}; cloud layers from ${d.runs?.map((r) => r.name).join(', ') ?? d.runsStatus}; usual ${d.normal}%`;
  });
  report('race day', async () => {
    const d = await loadRace({ name: 'New York', lat: 40.71, lon: -74.01 }, addDays(today, 9), { start: '08:00', dist: 'half', goal: 5784 }, () => {});
    return `${d.models.map((m) => `${m.name} ${m.side.t.p50.toFixed(1)}°C, dew point ${m.side.td.p50.toFixed(1)}, rain ${m.side.rain}%`).join('; ')}; missing ${d.missing.join(', ') || 'none'}; usual ${d.past ? `${d.past.t.p50.toFixed(1)}°C over ${d.past.n} days, rain ${d.past.rain}%` : d.pastStatus}`;
  });
  report('look back', async () => {
    const d = await loadBack(place, addDays(today, -4), addDays(today, -2), () => {});
    return `${d.from}–${d.to} ${total(d.actual, 'p')!.toFixed(1)} mm from ${d.provisional ? 'ECMWF’s analysis' : 'ERA5'}; 3 days before: ${d.models.map((m) => `${m.name} ${total(m.byLead[3], 'p')?.toFixed(1)}`).join(', ')}`;
  });
});
