import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadBack, missBy, total } from './back';
import { renderBack } from './back-card';
import type { MemberDay } from './stats';

const DAY = 86_400_000;
const place = { name: 'Yosemite Valley', lat: 37.741, lon: -119.578 };
const now = Date.parse('2026-12-24T22:00Z'); // 2 pm on Christmas Eve there

/** A made-up archive: 12 mm fell on the 20th at 5 °C; forecasts add 1 mm and 0.5 °C for every day ahead. ERA5 stops on the 18th. */
function archive(o: { gap?: boolean } = {}) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    const q = new URL(url).searchParams;
    const start = Date.parse(q.get('start_date')!);
    const n = (Date.parse(q.get('end_date')!) - start) / DAY + 1;
    const time = Array.from({ length: n * 24 }, (_, i) => new Date(start + i * 3600_000).toISOString().slice(0, 16));
    const hourly: any = { time };
    for (const v of q.get('hourly')!.split(',')) {
      const lead = Number(v.match(/previous_day(\d)/)?.[1] ?? 0);
      hourly[v] = time.map((t) => {
        if (q.get('models') === 'era5' && t >= '2026-12-19') return null;
        if (o.gap && q.get('models') === 'ecmwf_ifs' && t >= '2026-12-22') return null;
        if (v.startsWith('precipitation')) return t.startsWith('2026-12-20') ? (12 + lead) / 24 : 0;
        return 5 + 0.5 * lead + (v.startsWith('dew') ? -1 : 0);
      });
    }
    return { ok: true, json: async () => ({ timezone: 'America/Los_Angeles', utc_offset_seconds: -28_800, elevation: 1224, hourly }) };
  });
  return asked;
}
afterEach(() => vi.unstubAllGlobals());

describe('looking back', () => {
  it('sets each lead’s forecast against what happened', async () => {
    archive();
    const d = await loadBack(place, '2026-12-19', '2026-12-21', () => {}, now);
    expect(d.days).toEqual(['2026-12-19', '2026-12-20', '2026-12-21']);
    expect(total(d.actual, 'p')).toBeCloseTo(12);
    expect(d.models.map((m) => m.name)).toEqual(['AIFS', 'IFS', 'GFS']);
    expect([7, 3, 1].map((n) => Math.round(total(d.models[0].byLead[n], 'p')!))).toEqual([19, 15, 13]);
    expect(missBy(d.models[0].byLead[3], d.actual)).toBeCloseTo(1.5);
  });
  it('uses ERA5 where it has every day, and ECMWF’s analysis until then', async () => {
    archive();
    expect((await loadBack(place, '2026-12-10', '2026-12-12', () => {}, now)).provisional).toBe(false);
    expect((await loadBack(place, '2026-12-17', '2026-12-20', () => {}, now)).provisional).toBe(true);
  });
  it('stops at yesterday there, and at the last full day of the analysis', async () => {
    archive();
    const d = await loadBack(place, '2026-12-23', '2026-12-26', () => {}, now);
    expect([d.from, d.to]).toEqual(['2026-12-23', '2026-12-23']);
    archive({ gap: true });
    expect((await loadBack(place, '2026-12-20', '2026-12-23', () => {}, now)).to).toBe('2026-12-21');
  });
  it('says how it went, in both languages', async () => {
    archive();
    const d = await loadBack(place, '2026-12-20', '2026-12-20', () => {}, now);
    const label = (lang: 'en' | 'zh', units: 'F' | 'C') => renderBack(d, lang, units, (t, s) => t.length * s * 0.5, { display: 'x', body: 'y' }).svg.match(/aria-label="([^"]*)"/)![1];
    expect(label('zh', 'C')).toBe('12/20（周日）：实际下了 12 毫米. 提前 3 天，各模型都报多了');
    expect(label('en', 'F')).toBe('Sun, Dec 20: 0.47 in fell. 3 days before, every model had too much');
  });
});

describe('totals', () => {
  const day = (p: number) => ({ p, r: p, sn: 0, tx: 1, tn: 0 }) as MemberDay;
  it('are unknown when a day is missing', () => {
    expect(total([day(1), day(2)], 'p')).toBe(3);
    expect(total([day(1), null], 'p')).toBeNull();
    expect(missBy([null, null], [day(1), day(2)])).toBeNull();
  });
});
