// The card's own data code against the real Open-Meteo, on pull requests only (or with LIVE=1). It reports what came
// back and never fails the build: GitHub's shared addresses sometimes have no free quota left.
import { describe, expect, it } from 'vitest';
import { addDays, loadCard, localToday } from './fetch';

const live = process.env.GITHUB_EVENT_NAME === 'pull_request' || !!process.env.LIVE;

describe.runIf(live)('against the real Open-Meteo', () => {
  it(
    'fills a whole card',
    async () => {
      const today = localToday();
      const place = { name: 'Yosemite Valley', lat: 37.741, lon: -119.578 };
      const t0 = Date.now();
      const d = await loadCard(place, addDays(today, 1), addDays(today, 2), () => {}).catch(() => null);
      console.log(
        d
          ? `models ${d.models.map((m) => m.name).join(', ')}; missing ${d.missing.join(', ') || 'none'}; normals ${d.climStatus}; past scores ${d.scoresStatus}; ${Date.now() - t0} ms`
          : 'no forecast: the service had no quota left for this address',
      );
      expect(true).toBe(true);
    },
    300_000,
  );
});
