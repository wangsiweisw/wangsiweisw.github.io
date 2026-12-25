import { describe, expect, it } from 'vitest';
import { readLink } from './link';

describe('readLink', () => {
  it('reads a shared range', () => {
    const l = readLink('?lat=37.741&lon=-119.578&name=Yosemite+Valley&detail=California&from=2026-12-25&to=2026-12-26&lang=zh');
    expect(l).toEqual({ place: { name: 'Yosemite Valley', detail: 'California', lat: 37.741, lon: -119.578 }, from: '2026-12-25', to: '2026-12-26', zh: true });
  });

  it('takes an old single-date link, and falls back to coordinates for a name', () => {
    const l = readLink('?lat=47.6&lon=-122.3&date=2026-12-09');
    expect(l.place!.name).toBe('47.60°N, 122.30°W');
    expect([l.from, l.to]).toEqual(['2026-12-09', '2026-12-09']);
  });

  it('ignores a place that is not on Earth, or half given', () => {
    expect(readLink('?lat=99&lon=0').place).toBe(null);
    expect(readLink('?lat=12').place).toBe(null);
    expect(readLink('').from).toBe(null);
  });
});
