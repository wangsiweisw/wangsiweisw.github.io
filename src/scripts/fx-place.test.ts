import { describe, expect, it } from 'vitest';
import { cityOf, firstCity } from './fx-place';

const listed = [
  { id: 'nyc', name: 'New York', lat: 40.71, lon: -74.01, tz: 'America/New_York' },
  { id: 'bj', name: 'Beijing', lat: 39.9, lon: 116.4, tz: 'Asia/Shanghai' },
];

describe('where a visit begins', () => {
  it('is the place in a shared link', () => {
    expect(firstCity('?lat=39.739&lon=-104.985&name=Denver&detail=Colorado', listed)).toEqual({ id: 'q39.74_-104.98', name: 'Denver', lat: 39.739, lon: -104.985, detail: 'Colorado' });
  });
  it('is the first city on the list without one, or when the link makes no sense', () => {
    expect(firstCity('', listed)).toBe(listed[0]);
    expect(firstCity('?mode=sky', listed)).toBe(listed[0]);
    expect(firstCity('?lat=95&lon=10', listed)).toBe(listed[0]);
  });
  it('gives the same place the same id, however it was found', () => {
    expect(cityOf({ name: 'Denver', lat: 39.739, lon: -104.985 }).id).toBe(cityOf({ name: '丹佛', lat: 39.741, lon: -104.985 }).id);
  });
});
