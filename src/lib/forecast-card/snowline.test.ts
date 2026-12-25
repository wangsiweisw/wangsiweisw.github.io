import { describe, expect, it } from 'vitest';
import { around, humidity, levels, snowAt, snowLine, snowShare, snowTotals, waterTotals, wetBulb, wetHours, type Wet } from './snowline';
import { dailyFrom, memberSeries, summarize, type Hourly, type MemberDay } from './stats';

describe('wet bulb', () => {
  it('matches the textbook', () => {
    // Stull (2011): 20 °C at 50% humidity has a wet bulb of 13.7 °C
    expect(wetBulb(20, 0.5)).toBeCloseTo(13.7, 0);
    expect(wetBulb(5, 1)).toBeCloseTo(5, 6);
    expect(wetBulb(-15, 1)).toBeCloseTo(-15, 6);
    // dry air a little above freezing can still snow
    expect(wetBulb(4, 0.4)).toBeLessThan(0);
  });
  it('gets humidity from the dew point', () => {
    expect(humidity(20, 9.3)).toBeCloseTo(0.5, 2);
    expect(humidity(3, 3)).toBe(1);
  });
});

describe('rain or snow', () => {
  it('goes from all snow to all rain across a few degrees, half and half at 0.8 °C', () => {
    expect(snowShare(-2)).toBeGreaterThan(0.98);
    expect(snowShare(0.814)).toBeCloseTo(0.5, 2);
    expect(snowShare(3.5)).toBeLessThan(0.02);
  });
  it('turns rain into snow on the way up', () => {
    // 5 °C and saturated: rain here, snow 1000 m higher (−1.5 °C). 10 mm of water is 7 cm of snow.
    expect(snowAt(1200)(10, 5, 5, 3)).toBeLessThan(0.1);
    expect(snowAt(1200, 1000)(10, 5, 5, 3)).toBeCloseTo(7, 0);
    // no dew point: the model's own snowfall
    expect(snowAt(1200)(10, 5, null, 3)).toBe(3);
  });
});

const members = (t: number[]): Wet[] => t.map((x) => [{ t: x, rh: 1, p: 6 }, { t: x, rh: 1, p: 4 }]);
describe('by elevation', () => {
  it('adds up each member at a height', () => {
    const [lo, mid, hi] = snowTotals(members([5, 5, 5, -3, -3]), 1200, 1200);
    expect(lo).toBeLessThan(0.1);
    expect(mid).toBeLessThan(0.1);
    expect(hi).toBeCloseTo(7, 0);
    expect(snowTotals(members([5, 5, 5, -3, -3]), 1200, 2400)[1]).toBeCloseTo(7, 0);
    expect(waterTotals(members([5, -3]))).toEqual([10, 10, 10]);
  });
  it('finds the snow line', () => {
    // saturated: half snow at 0.8 °C, which 7.3 °C reaches 1000 m up
    expect(snowLine(members([7.314]), 1200)![1]).toBeCloseTo(2200, -1.3);
    // drier air snows lower down
    expect(snowLine([[{ t: 7.314, rh: 0.6, p: 5 }]], 1200)![1]).toBeLessThan(1900);
    // nothing to say when hardly any member gets precipitation
    expect(snowLine([...members([5]), ...Array.from({ length: 9 }, (): Wet => [])], 1200)).toBeNull();
    expect(snowLine([], 1200)).toBeNull();
  });
  it('compares round heights around the place, and its own', () => {
    expect(levels({ here: 1224, lo: 690, hi: 3180 }, false)).toEqual([3000, 2500, 2000, 1500, 1224, 1000]);
    expect(levels({ here: 1224, lo: 690, hi: 3180 }, true).map((m) => Math.round(m / 0.3048))).toEqual([10000, 8000, 6000, 4016]);
    expect(levels({ here: 20, lo: 0, hi: 420 }, false)).toEqual([400, 200, 20]);
  });
  it('looks at the land about 25 km around, across the date line too', () => {
    const { lats, lons } = around(37.741, -119.578);
    expect(lats.split(',')).toHaveLength(25);
    expect(lats.split(',')[0]).toBe('37.525');
    expect(Math.max(...lons.split(',').map(Number))).toBeCloseTo(-119.578 + 0.273, 2);
    expect(around(-17, 179.95).lons.split(',').every((x) => Math.abs(Number(x)) <= 180)).toBe(true);
  });
});

describe('in the ensemble statistics', () => {
  const time = Array.from({ length: 24 }, (_, i) => `2026-12-25T${String(i).padStart(2, '0')}:00`);
  const h = {
    time,
    temperature_2m: time.map(() => 4),
    dew_point_2m: time.map(() => 4),
    precipitation: time.map((_, i) => (i < 10 ? 1 : 0)),
    snowfall: time.map(() => 0),
    temperature_2m_member01: time.map(() => 4),
    dew_point_2m_member01: time.map(() => 4),
    precipitation_member01: time.map(() => 0),
    snowfall_member01: time.map(() => 0),
  } as Hourly;
  it('splits every model’s precipitation at the height asked for', () => {
    const at = (rise: number) => summarize(memberSeries(h, snowAt(1200, rise)).get('2026-12-25')!.filter(Boolean) as MemberDay[]);
    expect([at(0).pRain, at(0).pSnow]).toEqual([50, 0]);
    expect([at(1000).pRain, at(1000).pSnow]).toEqual([0, 50]);
    expect([memberSeries(h).get('2026-12-25')![0]!.r, memberSeries(h).get('2026-12-25')![0]!.sn]).toEqual([10, 0]);
  });
  it('does the same for past days', () => {
    const { rain_sum, snowfall_sum, precipitation_sum } = dailyFrom([h], snowAt(1200, 1000));
    expect(precipitation_sum).toEqual([10]);
    expect(snowfall_sum[0]!).toBeCloseTo(7, 0);
    expect(rain_sum[0]!).toBeLessThan(0.3);
  });
  it('keeps only the wet hours of the days asked for, or nothing without dew points', () => {
    expect(wetHours(h, ['2026-12-25'])!.map((m) => m.length)).toEqual([10, 0]);
    expect(wetHours(h, ['2026-12-26'])).toBeNull();
    expect(wetHours({ ...h, dew_point_2m: time.map(() => null), dew_point_2m_member01: time.map(() => null) } as Hourly, ['2026-12-25'])).toBeNull();
  });
});
