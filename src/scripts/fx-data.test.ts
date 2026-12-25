import { describe, expect, it } from 'vitest';
import { WorldSource, refine, regionFor, type World } from './fx-data';

const world: World = {
  generated: '2026-12-25T00:00Z',
  res: 1,
  steps: [0, 6, 12, 18],
  n: 80,
  w: -180,
  rows: 156,
  cols: 360,
  tile: [26, 36],
  models: { aifs: { run: '2026-12-24T12:00Z', fields: {} }, gfs: { run: '2026-12-24T18:00Z', fields: {} } },
};
const place = (lat: number, lon: number) => ({ id: 'x', name: 'x', lat, lon });

describe('a region of the world', () => {
  it('covers the area around a place, at twice the grid’s detail', () => {
    const s = new WorldSource(world, regionFor(place(39.74, -104.99)));
    expect([s.lats[0], s.lats.at(-1)]).toEqual([55, 24]);
    expect(s.lons[0]).toBeLessThan(-104.99 - 26);
    expect(s.lons.at(-1)!).toBeGreaterThan(-104.99 + 26);
    expect(s.lats[1] - s.lats[0]).toBe(-0.5);
    expect([s.lats.length, s.lons.length]).toEqual([s.rows, s.cols]);
  });
  it('runs on past the date line', () => {
    const s = new WorldSource(world, regionFor(place(-18.14, 178.44)));
    expect(s.lons[0]).toBeLessThan(158);
    expect(s.lons.at(-1)!).toBeGreaterThan(199);
  });
  it('starts every model at the newest run', () => {
    const s = new WorldSource(world, regionFor(place(0, 0)));
    expect(new Date(s.time[0]).toISOString()).toBe('2026-12-24T18:00:00.000Z');
    expect(s.time).toHaveLength(3); // the older run has one step less to give
  });
  it('leaves Antarctica to the live fallback', () => {
    expect(WorldSource.covers(world, regionFor(place(-54.8, -68.3)))).toBe(true);
    expect(WorldSource.covers(world, regionFor(place(78.2, 15.6)))).toBe(true);
    expect(WorldSource.covers(world, regionFor(place(-77.8, 166.7)))).toBe(false);
  });
});

describe('refine', () => {
  it('keeps the points it has and puts a smooth curve between them', () => {
    // 0 1 4 9 on both axes: a parabola in x plus one in y
    const f = Float32Array.from({ length: 16 }, (_, i) => (i % 4) ** 2 + Math.floor(i / 4) ** 2);
    const g = refine(f, 4, 4);
    expect(g).toHaveLength(49);
    expect([g[0], g[2], g[4], g[6], g[14], g[48]]).toEqual([0, 1, 4, 9, 1, 18]);
    expect(g[3]).toBeCloseTo(2.25, 5); // 1.5²
    expect(g[3 * 7 + 3]).toBeCloseTo(4.5, 5);
  });
  it('never goes beyond its neighbours, so rain can’t turn negative', () => {
    const g = refine(Float32Array.from([0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 2, 7);
    expect(Math.min(...g)).toBe(0);
    expect(Math.max(...g)).toBe(10);
  });
});
