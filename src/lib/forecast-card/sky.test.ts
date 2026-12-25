import { describe, expect, it } from 'vitest';
import { altitude, moonAltitude, solarLongitude, whenSunAt } from '../../scripts/astro';
import { clockFor, hourIndex } from './clock';
import { SHOWERS, showerNear } from './showers';
import { bestHours, clearHours, clearNight, cloudMembers, moonTimes, nightOf, type Night } from './sky';

const HOUR = 3600_000;
const NYC = clockFor('America/New_York', -18_000);
const hhmm = (ms: number) => NYC.local(ms).slice(11);
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const near = (got: string, want: string, slack: number) => expect(Math.abs(minutes(got) - minutes(want))).toBeLessThanOrEqual(slack);

describe('a place’s clock', () => {
  it('follows the zone through a clock change, where Open-Meteo keeps one offset', () => {
    // US clocks go forward on 14 March 2027
    expect(NYC.local(Date.parse('2027-03-13T17:00Z'))).toBe('2027-03-13T12:00');
    expect(NYC.local(Date.parse('2027-03-14T17:00Z'))).toBe('2027-03-14T13:00');
    expect(NYC.utc('2027-03-14T13:00')).toBe(Date.parse('2027-03-14T17:00Z'));
    expect(NYC.utc('2027-03-13T12:00')).toBe(Date.parse('2027-03-13T17:00Z'));
  });
  it('handles half-hour zones and unknown ones', () => {
    expect(clockFor('Asia/Kolkata', 19_800).local(Date.parse('2026-12-24T06:30Z'))).toBe('2026-12-24T12:00');
    expect(clockFor('Not/AZone', 3600).local(Date.parse('2026-12-24T06:30Z'))).toBe('2026-12-24T07:30');
    expect([...hourIndex({ hourly: { time: ['2026-12-24T00:00'] }, utc_offset_seconds: 19_800 }).keys()]).toEqual([Date.parse('2026-12-23T18:30Z')]);
  });
});

describe('the night sky', () => {
  const night = nightOf('2026-12-24', NYC, 40.71, -74.01);
  it('is dark between the ends of twilight', () => {
    // sunset 16:33 and sunrise 7:18 in New York that night; stars from about 17:35 to 6:15
    expect(hhmm(night.dark[0].ms)).toBe('18:00');
    expect(hhmm(night.dark.at(-1)!.ms)).toBe('06:00');
    expect(night.lit).toBeGreaterThan(0.97);
  });
  it('shortens polar nights and has no dark hours under a midnight sun', () => {
    const tromso = clockFor('Europe/Oslo', 3600);
    expect(nightOf('2026-12-24', tromso, 69.65, 18.96).hours.length).toBeLessThanOrEqual(16);
    expect(nightOf('2027-06-20', tromso, 69.65, 18.96).hours).toHaveLength(0);
  });
  it('knows when the Moon rises and sets', () => {
    // timeanddate.com has moonset at 8:07 am on 24 December 2026 in New York, after dawn; two nights later the Moon rises at 7:09 pm
    expect(moonTimes(nightOf('2026-12-23', NYC, 40.71, -74.01), 40.71, -74.01).set).toBeNull();
    expect(moonAltitude(40.71, -74.01, Date.parse('2026-12-24T13:00Z'))).toBeGreaterThan(0);
    expect(moonAltitude(40.71, -74.01, Date.parse('2026-12-24T13:15Z'))).toBeLessThan(0);
  });
  it('puts Polaris about as high as the latitude', () => {
    expect(Math.abs(altitude(37.95, 89.26, 40.71, -74.01, Date.parse('2026-12-25T03:00Z')) - 40.71)).toBeLessThan(1);
  });
});

/** `members` clouds that are each clear (10%) or overcast (90%) by hour of the night, as Open-Meteo sends them. */
const clouds = (night: Night, members: ((i: number) => boolean)[]) => {
  const hourly: any = { time: night.hours.map((h) => new Date(h.ms - 18_000_000).toISOString().slice(0, 16)) };
  members.forEach((clear, m) => (hourly[m ? `cloud_cover_member${String(m).padStart(2, '0')}` : 'cloud_cover'] = night.hours.map((_, i) => (clear(i) ? 10 : 90))));
  return cloudMembers({ hourly, utc_offset_seconds: -18_000 });
};

describe('chances of a clear night', () => {
  const night = nightOf('2027-01-07', NYC, 40.71, -74.01); // new Moon
  const all = night.hours.length;
  it('counts members that are clear for at least half of the dark hours', () => {
    const c = clouds(night, [() => true, () => false, (i) => i < all / 2 + 1, (i) => i < 3]);
    expect(clearNight(c, night)).toBe(50);
    expect(Object.values(clearHours(c, night))[0]).toBe(75);
  });
  it('only looks at the hours still ahead', () => {
    const c = clouds(night, [(i) => i < all - 4]);
    expect(clearNight(c, night)).toBe(100);
    expect(clearNight(c, night, night.hours[all - 4].ms)).toBe(0);
    expect(Object.keys(clearHours(c, night, night.hours[all - 4].ms))).toHaveLength(4);
  });
  it('says nothing where the forecast doesn’t reach', () => {
    expect(clearNight(clouds(night, [() => true]), nightOf('2027-01-20', NYC, 40.71, -74.01))).toBeNull();
  });
  it('picks the clear stretch, and the moonless one when both are clear', () => {
    const hours = clearHours(clouds(night, [(i) => i >= 5 && i <= 7]), night);
    expect(bestHours(night, [hours])).toEqual({ from: night.hours[5].ms, to: night.hours[7].ms + HOUR, p: 100 });
    // never a single hour
    const one = bestHours(night, [clearHours(clouds(night, [(i) => i === 5]), night)])!;
    expect(one.to - one.from).toBe(2 * HOUR);
    // 30 December: the last-quarter Moon comes up around midnight
    const moonlit = nightOf('2026-12-30', NYC, 40.71, -74.01);
    const best = bestHours(moonlit, [clearHours(clouds(moonlit, [() => true]), moonlit)])!;
    expect(moonlit.hours.filter((h) => h.ms >= best.from && h.ms < best.to).every((h) => h.moon <= 0)).toBe(true);
  });
});

describe('meteor showers', () => {
  it('peak when the International Meteor Organization says', () => {
    // IMO 2027 calendar: Quadrantids 4 January 03:25 UT, Lyrids 23 April 01:40, Geminids 14 December about 20 h
    for (const [name, at] of [['Quadrantids', '2027-01-04T03:25Z'], ['April Lyrids', '2027-04-23T01:40Z'], ['Geminids', '2027-12-14T20:00Z']] as const) {
      const s = SHOWERS.find((x) => x.name.en === name)!;
      expect(Math.abs(whenSunAt(s.sun, Date.parse(at)) - Date.parse(at))).toBeLessThan(HOUR / 2);
    }
    // the March equinox of 2027, seen against the stars of 2000 (precession: 1.4° a century)
    expect(solarLongitude(Date.parse('2027-03-20T20:25Z'))).toBeCloseTo(360 - 0.38, 1);
  });
  it('are only mentioned around their peak', () => {
    expect(showerNear(Date.parse('2027-01-04T05:00Z'))?.shower.name.en).toBe('Quadrantids');
    expect(showerNear(Date.parse('2026-12-28T05:00Z'))).toBeNull();
  });
});
