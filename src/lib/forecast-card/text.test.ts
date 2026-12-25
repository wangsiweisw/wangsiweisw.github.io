import { describe, expect, it } from 'vitest';
import type { CardData } from './fetch';
import type { DayStat } from './stats';
import { seasonWindows } from './stats';
import { seasonLabel, verdict } from './text';

const fmt = { temp: (c: number) => `${Math.round(c)}°C`, delta: (c: number) => `${Math.round(c)}°C`, height: (m: number, step = 100) => `${Math.round(m / step) * step} m` };
const day = (o: Partial<DayStat>): DayStat => ({ n: 52, pRain: 40, pWet: 40, pHeavy: 5, pSnow: 0, snow: [0, 0, 0], hi: [5, 8, 11], lo: [0, 3, 5], ...o });

function card(o: { target?: Partial<DayStat>; models?: Record<string, number>; today?: string; normalHi?: number; scores?: boolean } = {}): CardData {
  const target = '2026-12-09';
  const t = day(o.target ?? {});
  const models = Object.entries(o.models ?? { GEFS: t.pRain }).map(([name, p]) => ({
    key: name.toLowerCase(),
    name,
    org: { en: '', zh: '' },
    byDay: { [target]: day({ ...o.target, pRain: p, pWet: p }) },
    range: null,
    wet: null,
    snowLine: {},
  }));
  return {
    place: { name: 'Seattle', lat: 47.6, lon: -122.3 },
    today: o.today ?? '2026-11-24',
    from: target,
    to: target,
    days: [target],
    models,
    terrain: null,
    missing: [],
    pooled: { [target]: t },
    atDay: t,
    range: null,
    clim: { [target]: { n: 450, pRain: 56, pWet: 56, pHeavy: 22, pSnow: 3, hi: o.normalHi ?? 10, lo: 4 } },
    climRange: null,
    climStatus: 'ok',
    scoresStatus: o.scores ? 'ok' : 'few',
    scores: o.scores
      ? [1, 2, 3, 4, 5, 6, 7].map((lead) => ({ lead, days: 191, base: 64, wetOk: 90 - lead, dryOk: 80 - lead, maeHi: 1 }))
      : null,
    seasons: [],
  };
}

describe('seasonLabel', () => {
  it('names the whole season even when the oldest window is a stub', () => {
    const d = { ...card(), seasons: seasonWindows('2026-12-27', '2026-12-24') };
    expect(d.seasons[0]).toEqual({ start: '2024-02-01', end: '2024-02-07' });
    expect(seasonLabel(d, 'en')).toBe('Nov 15–Feb 7, 2024–2026');
  });
});

describe('verdict', () => {
  it('puts the chance in tenths and compares with normal', () => {
    const v = verdict(card({ target: { pRain: 38 } }), 'en', fmt);
    expect(v.headline).toEqual(['Wed, Dec 9: about a 4 in 10 chance of rain', '2°C colder than usual']);
    expect(v.lede).toContain("can't be checked");
  });

  it('says so when the models disagree', () => {
    const v = verdict(card({ target: { pRain: 38 }, models: { GEFS: 52, GEM: 19 } }), 'zh', fmt);
    expect(v.headline[0]).toBe('12/9（周三）大约四成会下雨');
    expect(v.lede).toContain('模型还对不上：GEFS 52%，GEM 19%');
  });

  it('says when an ensemble is missing from the card', () => {
    const d = { ...card({ target: { pRain: 60 } }), missing: ['GEFS'] };
    expect(verdict(d, 'en', fmt).lede).toContain("GEFS couldn't be loaded this time and isn't counted.");
    expect(verdict(d, 'zh', fmt).lede).toContain('GEFS 这次没拿到，没有算进来。');
  });

  it('says when they split on snow, even if rain leads', () => {
    const d = card({ target: { pRain: 95, pSnow: 60 }, models: { AIFS: 98, IFS: 90 } });
    d.models[0].byDay[d.from].pSnow = 2;
    d.models[1].byDay[d.from].pSnow = 94;
    expect(verdict(d, 'zh', fmt).lede).toContain('下雪的概率，模型还对不上：IFS 94%，AIFS 2%');
    expect(verdict(d, 'en', fmt).lede).toContain('The models disagree on snow: IFS 94%, AIFS 2%.');
  });

  it('keeps rain and snow apart, leading with the likelier', () => {
    expect(verdict(card({ target: { pRain: 10, pSnow: 70, hi: [-5, -3, 0] } }), 'en', fmt).headline[0]).toBe('Wed, Dec 9: about a 7 in 10 chance of snow');
    expect(verdict(card({ target: { pRain: 40, pSnow: 35 } }), 'en', fmt).headline[0]).toBe('Wed, Dec 9: about a 4 in 10 chance of rain; 35% for snow');
    expect(verdict(card({ target: { pRain: 40, pSnow: 35 } }), 'zh', fmt).headline[0]).toBe('12/9（周三）大约四成会下雨，下雪也有 35%');
  });

  it('says which side of the snow line a place in the mountains is on', () => {
    const d = card({ target: { pRain: 90, pWet: 95 }, models: { AIFS: 90, IFS: 92 } });
    // saturated air at 5 °C and 8 °C: snow starts (5 − 0.8) / 6.5 and (8 − 0.8) / 6.5 km up
    d.models[0].wet = Array.from({ length: 5 }, () => [{ t: 5, rh: 1, p: 10 }]);
    d.models[1].wet = Array.from({ length: 5 }, () => [{ t: 8, rh: 1, p: 10 }]);
    d.terrain = { here: 1224, lo: 700, hi: 3200 };
    expect(verdict(d, 'zh', fmt).lede).toContain('雪线平均在 1900–2300 m，这里（1220 m）比它低，多半是雨。');
    d.terrain = { here: 3000, lo: 2500, hi: 3900 };
    for (const m of d.models) m.wet = m.wet!.map(() => [{ t: -12, rh: 1, p: 10 }]);
    expect(verdict(d, 'en', fmt).lede).toContain("It's cold enough for snow at every height around here.");
    d.terrain = null;
    expect(verdict(d, 'zh', fmt).lede).not.toContain('雪线');
  });

  it('quotes the past hit rate for forecasts a few days out', () => {
    const v = verdict(card({ target: { pRain: 3, pWet: 3 }, today: '2026-12-06', scores: true }), 'en', fmt);
    expect(v.headline[0]).toBe('Wed, Dec 9: almost certainly dry');
    expect(v.lede).toContain('forecasts 3 days out that said "dry" were right 77% of the time');
  });

  it('sums up a range by wet days', () => {
    const d = card({ target: { pRain: 60 } });
    d.to = '2026-12-13';
    d.days = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
    for (const x of d.days) d.pooled[x] = day({ pRain: 60 });
    d.range = { n: 52, pAnyRain: 90, pAnySnow: 0, pAnyWet: 90, rainDays: [2, 3, 3.4], snowDays: [0, 0, 0], snowTotal: [0, 0, 0] };
    d.climRange = { years: 20, pAnyRain: 95, pAnySnow: 0, rainDays: 2.9, snowDays: 0, hi: 10, lo: 4 };
    const v = verdict(d, 'en', fmt);
    expect(v.headline[0]).toBe('Dec 9–Dec 13: rain on about 2–3 of 5 days');
    expect(verdict(d, 'zh', fmt).headline[0]).toBe('12/9–12/13：5 天里大约 2–3 天下雨');
  });
});
