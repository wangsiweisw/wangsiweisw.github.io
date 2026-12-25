import { afterEach, describe, expect, it, vi } from 'vitest';
import { clockFor, hourIndex } from './clock';
import { loadRace, parseGoal, raceTimes, runOf, side, type RaceData, type Run } from './race';
import { renderRace } from './race-card';

const DAY = 86_400_000;
const HOUR = 3600_000;

describe('goal times', () => {
  it('reads them the way runners write them', () => {
    expect(parseGoal('1:36:24', 'half')).toBe(5784);
    expect(parseGoal('1:45', 'half')).toBe(6300); // an hour and three quarters, not a minute and a bit
    expect(parseGoal('4:05', 'full')).toBe(14_700);
    expect(parseGoal('22:08', '5k')).toBe(1328);
    expect(parseGoal('50', '10k')).toBe(3000);
    // a phone's number pad has no colon, and a Chinese keyboard has a wide one
    expect(parseGoal('13624', 'half')).toBe(5784);
    expect(parseGoal('2208', '5k')).toBe(1328);
    expect(parseGoal('145', 'half')).toBe(6300);
    expect(parseGoal('1：36：24', 'half')).toBe(5784);
    expect(parseGoal('1.36.24', 'half')).toBe(5784);
  });
  it('turns down what nobody runs', () => {
    for (const [text, dist] of [['', 'half'], ['fast', 'half'], ['0:30:00', 'half'], ['9:00:00', 'half'], ['5:00', '5k']] as const) expect(parseGoal(text, dist)).toBeNull();
  });
});

describe('the hours of a race', () => {
  const nyc = clockFor('America/New_York', -18_000);
  it('go by the clock on the wall, summer time included', () => {
    const r = raceTimes(nyc, '2027-07-18', { start: '07:30', dist: 'half', goal: 6300 });
    expect(new Date(r.from).toISOString()).toBe('2027-07-18T11:30:00.000Z');
    expect((r.to - r.from) / 1000).toBe(6300);
    expect(r.hours.map((h) => nyc.local(h).slice(11))).toEqual(['06:00', '07:00', '08:00', '09:00', '10:00']);
  });
  it('average the weather from gun to finish, and count only the rain in between', () => {
    const time = Array.from({ length: 24 }, (_, i) => `2026-12-24T${String(i).padStart(2, '0')}:00`);
    const at = hourIndex({ hourly: { time } });
    const up = time.map((_, i) => i); // a degree an hour
    const c = { temperature_2m: up, dew_point_2m: up.map((v) => v - 5), wind_speed_10m: up.map(() => 10), precipitation: time.map((_, i) => (i === 9 ? 2 : 0)) };
    const r = runOf(c, at, Date.parse('2026-12-24T08:30Z'), Date.parse('2026-12-24T10:30Z'))!;
    expect([r.t0, r.t1, r.t, r.td, r.wind]).toEqual([8.5, 10.5, 9.5, 4.5, 10]);
    expect(r.rain).toBeCloseTo(1); // 2 mm fell from 8 to 9; the race saw half of that hour
    expect(runOf(c, at, Date.parse('2026-12-24T22:30Z'), Date.parse('2026-12-25T01:00Z'))).toBeNull();
  });
  it('adds up temperature and dew point the way Hadley’s table wants', () => {
    const run = (t: number, td: number, rain: number): Run => ({ t0: t, t1: t, t, td, wind: 5, rain });
    const s = side([run(20, 15, 0), run(20, 15, 0.1), run(20, 15, 3)]);
    expect(s.score.p50).toBe(127); // 68 + 59 °F
    expect(s.rain).toBe(33);
  });
});

describe('a race card', () => {
  /** Made-up weather: the hour of the day in °C plus `warm`, 2 mm of rain at 9 on odd days. */
  const stub = (warm = 0) => {
    const asked: URL[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      const u = new URL(url);
      asked.push(u);
      const q = u.searchParams;
      const answer = (from = '2026-12-24', to?: string) => {
        const start = Date.parse(from);
        const n = to ? (Date.parse(to) - start) / DAY + 1 : Number(q.get('forecast_days'));
        const ms = Array.from({ length: n * 24 }, (_, i) => start + i * HOUR);
        const hourly: any = { time: ms.map((t) => new Date(t).toISOString().slice(0, 16)) };
        const members = u.host.startsWith('ensemble') ? ['', '_member01', '_member02'] : [''];
        for (const v of q.get('hourly')!.split(','))
          members.forEach((m, k) => (hourly[v + m] = ms.map((t) => (v === 'precipitation' ? (new Date(t).getUTCHours() === 9 && (t / DAY) % 2 >= 1 ? 2 : 0) : v === 'wind_speed_10m' ? 8 : new Date(t).getUTCHours() + warm + k - (v === 'dew_point_2m' ? 4 : 0)))));
        return { timezone: 'America/New_York', utc_offset_seconds: -18_000, hourly };
      };
      const [starts, ends] = ['start_date', 'end_date'].map((k) => q.get(k)?.split(',') ?? []);
      return { ok: true, json: async () => (starts.length > 1 ? starts.map((s, i) => answer(s, ends[i])) : answer(starts[0], ends[0])) };
    });
    return asked;
  };
  afterEach(() => vi.unstubAllGlobals());
  const now = Date.parse('2026-12-24T22:00Z');
  const label = (d: RaceData, lang: 'en' | 'zh', units: 'F' | 'C') => renderRace(d, lang, units, (t, s) => t.length * s * 0.5, { display: 'x', body: 'y' }).svg.match(/aria-label="([^"]*)"/)![1];

  it('uses the ensembles for a race within two weeks, and past years beside them', async () => {
    const asked = stub();
    const seen: string[] = [];
    const d = await loadRace({ name: 'New York', lat: 40.71, lon: -74.01 }, '2027-01-02', { start: '08:00', dist: 'half', goal: 7200 }, (x) => seen.push(x.pastStatus), now, '2026-12-24');
    // the forecast at once, then the past years as they come in, five at a time
    expect(seen).toEqual(['loading', 'loading', 'loading', 'loading', 'ok']);
    expect(d.models.map((m) => m.name)).toEqual(['AIFS', 'IFS', 'GEFS']);
    expect([d.models[0].side.t0.p50, d.models[0].side.t1.p50]).toEqual([9, 11]);
    expect(d.past!.n).toBe(140); // seven days in each of 20 years
    expect(d.past!.years.at(-1)!.year).toBe(2026);
    expect(asked.filter((u) => u.host.startsWith('archive'))).toHaveLength(4);
    expect(label(d, 'zh', 'C')).toBe('1/2（周六）08:00 起跑：9°C，跑完时 11°C. 气温合适，不用调整配速');
  });
  it('falls back on past years alone for a race months away, summer time and all', async () => {
    const asked = stub(18);
    const d = await loadRace({ name: 'New York', lat: 40.72, lon: -74.01 }, '2027-07-18', { start: '07:30', dist: 'half', goal: 6300 }, () => {}, now, '2026-12-24');
    expect(asked.some((u) => u.host.startsWith('ensemble'))).toBe(false);
    // 7:30 on a July morning is 6:30 by the answer's winter clock
    expect(d.past!.t0.p50).toBeCloseTo(24.5);
    expect(label(d, 'en', 'F')).toBe('Sun, Jul 18, 7:30 am start: usually 76°F, 79°F by the finish. Expect to run 14–22 seconds slower per mile'); // 78 + 71 °F: 3–4.5%
  });
  it('moves a date that has passed to today', async () => {
    stub();
    expect((await loadRace({ name: 'New York', lat: 40.73, lon: -74.01 }, '2026-12-20', { start: '08:00', dist: '5k', goal: null }, () => {}, now, '2026-12-24')).date).toBe('2026-12-24');
  });
});
