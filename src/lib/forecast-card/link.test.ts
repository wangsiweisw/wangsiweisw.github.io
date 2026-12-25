import { describe, expect, it } from 'vitest';
import { RACE, readLink, writeLink } from './link';

describe('readLink', () => {
  it('reads a shared range', () => {
    expect(readLink('?lat=37.741&lon=-119.578&name=Yosemite+Valley&detail=California%2C+United+States&from=2026-12-24&to=2026-12-25&lang=zh')).toEqual({
      place: { name: 'Yosemite Valley', detail: 'California, United States', lat: 37.741, lon: -119.578 },
      mode: 'weather',
      from: '2026-12-24',
      to: '2026-12-25',
      race: RACE,
      zh: true,
    });
  });
  it('takes one day, or none', () => {
    expect(readLink('?lat=1&lon=2&from=2026-12-24').to).toBe('2026-12-24');
    expect(readLink('?lat=1&lon=2').from).toBeNull();
    expect(readLink('?lat=1&lon=2').to).toBeNull();
  });
  it('takes an old single-date link', () => {
    const l = readLink('?lat=47.6&lon=-122.3&date=2026-12-09');
    expect([l.from, l.to]).toEqual(['2026-12-09', '2026-12-09']);
  });
  it('falls back to coordinates for a name, and cuts long ones', () => {
    expect(readLink('?lat=-33.9&lon=151.2').place!.name).toBe('33.90°S, 151.20°E');
    expect(readLink(`?lat=1&lon=2&name=${'x'.repeat(500)}`).place!.name).toHaveLength(80);
  });
  it('ignores places, dates and modes that make no sense', () => {
    expect(readLink('?lat=91&lon=0').place).toBeNull();
    expect(readLink('?lat=abc&lon=0').place).toBeNull();
    expect(readLink('?lat=1').place).toBeNull();
    expect(readLink('?lat=1&lon=2&from=tomorrow').from).toBeNull();
    expect(readLink('?lat=1&lon=2&mode=horoscope').mode).toBe('weather');
    expect(readLink('').place).toBeNull();
  });
});

describe('writeLink', () => {
  const place = { name: 'Cherry Springs & <b>', detail: 'Pennsylvania', lat: 41.66, lon: -77.82 };
  it('comes back the same through readLink', () => {
    const url = new URL(writeLink('https://siweiwang.me', { place, mode: 'sky', from: '2027-01-03', to: '2027-01-03', race: RACE, zh: true }));
    expect(url.pathname + url.hash).toBe('/forecast/#card');
    expect(readLink(url.search)).toEqual({ place, mode: 'sky', from: '2027-01-03', to: '2027-01-03', race: RACE, zh: true });
  });
  it('carries a race', () => {
    const race = { start: '07:30', dist: 'full' as const, goal: 4 * 3600 + 5 * 60 };
    const url = new URL(writeLink('https://siweiwang.me', { place, mode: 'race', from: '2027-03-21', to: '2027-03-21', race, zh: false }));
    expect(url.searchParams.get('goal')).toBe('4:05:00');
    expect(readLink(url.search).race).toEqual(race);
    // nonsense falls back to an ordinary race
    expect(readLink('?lat=1&lon=2&mode=race&start=25:00&dist=constructor&goal=soon').race).toEqual(RACE);
  });
  it('leaves out what goes without saying', () => {
    expect(new URL(writeLink('https://siweiwang.me', { place: { name: 'A', lat: 1, lon: 2 }, mode: 'weather', from: '2027-01-03', to: '2027-01-03', race: RACE, zh: false })).search).toBe('?lat=1.000&lon=2.000&name=A&from=2027-01-03');
  });
});
