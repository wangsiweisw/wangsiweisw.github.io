import { afterEach, describe, expect, it, vi } from 'vitest';
import { getJSON, getSpans, onHold } from './open-meteo';

/** A stand-in server that refuses anything past `limit` open requests, like the free tier. */
function server(limit: number) {
  const s = { open: 0, peak: 0, refused: 0 };
  vi.stubGlobal('fetch', async () => {
    if (s.open >= limit) {
      s.refused++;
      return new Response(JSON.stringify({ error: true, reason: 'Too many concurrent requests' }), { status: 429 });
    }
    s.peak = Math.max(s.peak, ++s.open);
    await new Promise((r) => setTimeout(r, 5));
    s.open--;
    return new Response('{"ok":true}');
  });
  return s;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('getJSON', () => {
  it('gets a burst of requests through without tripping the limit on open requests', async () => {
    const s = server(5);
    const got = await Promise.all(Array.from({ length: 32 }, (_, i) => getJSON(`https://archive-api.open-meteo.com/v1/archive?i=${i}`)));
    expect(got.every((j) => j?.ok)).toBe(true);
    expect(s.refused).toBe(0);
    expect(s.peak).toBeLessThan(5);
  });

  it('counts past weather and past forecasts together, each until its whole answer is in', async () => {
    let open = 0;
    let peak = 0;
    const body = async () => (await new Promise((r) => setTimeout(r, 5)), open--, { ok: true });
    vi.stubGlobal('fetch', async () => ((peak = Math.max(peak, ++open)), { ok: true, status: 200, json: body }));
    const urls = Array.from({ length: 24 }, (_, i) => `https://${i % 2 ? 'archive' : 'previous-runs'}-api.open-meteo.com/v1?i=${i}`);
    await Promise.all(urls.map((u) => getJSON(u)));
    expect(peak).toBe(4);
  });

  it('tries again when told there are too many at once', async () => {
    let n = 0;
    vi.stubGlobal('fetch', async () => (n++ ? new Response('{"ok":true}') : new Response('{"reason":"Too many concurrent requests"}', { status: 429 })));
    expect(await getJSON('https://a.open-meteo.com/x')).toEqual({ ok: true });
  });

  it('waits for the next minute when this one is used up, and says how long that is', async () => {
    vi.useFakeTimers();
    let n = 0;
    vi.stubGlobal('fetch', async () => (n++ ? new Response('{"ok":true}') : new Response('{"reason":"Minutely API request limit exceeded. Please try again in one minute."}', { status: 429 })));
    const told: number[] = [];
    onHold((seconds) => told.push(seconds));
    const got = getJSON('https://c.open-meteo.com/x');
    await vi.advanceTimersByTimeAsync(62_000);
    expect(await got).toEqual({ ok: true });
    expect(told).toHaveLength(1);
    expect(told[0] >= 5 && told[0] <= 65).toBe(true);
  });

  it('gives up at once on a spent daily limit', async () => {
    let n = 0;
    vi.stubGlobal('fetch', async () => (n++, new Response('{"reason":"Daily API request limit exceeded."}', { status: 429 })));
    expect(await getJSON('https://b.open-meteo.com/x')).toBe(null);
    expect(n).toBe(1);
  });
});

describe('getSpans', () => {
  const year = (y: number) => ({ start: `${y}-12-20`, end: `${y}-12-28` });
  const place = { lat: 41.05, lon: -73.54 };
  /** Answers each span with its own dates, the way the service does: a list for several places, bare for one. */
  const service = (lost = '') => {
    const asked: URLSearchParams[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      const q = new URL(url).searchParams;
      asked.push(q);
      if (lost && url.includes(lost)) return new Response('{"reason":"no"}', { status: 400 });
      const got = q.get('start_date')!.split(',').map((s, i) => ({ span: `${s} ${q.get('end_date')!.split(',')[i]}`, lat: q.get('latitude')!.split(',')[i] }));
      return new Response(JSON.stringify(got.length > 1 ? got : got[0]));
    });
    return asked;
  };

  it('asks for five at a time and hands back one answer per span, in order', async () => {
    const asked = service();
    const spans = [2015, 2016, 2017, 2018, 2019, 2020].map(year);
    const got = await Promise.all(getSpans('https://e.open-meteo.com/x', place, 'hourly=rain', spans));
    expect(got.map((j) => j.span)).toEqual(spans.map((s) => `${s.start} ${s.end}`));
    expect(got.every((j) => j.lat === '41.05')).toBe(true);
    expect(asked.map((q) => q.get('longitude'))).toEqual(['-73.54,-73.54,-73.54,-73.54,-73.54', '-73.54']);
    expect(asked[0].get('hourly')).toBe('rain');
  });

  it('gives null for the spans of a request that failed, and keeps the rest', async () => {
    service('2016-12-20');
    const got = await Promise.all(getSpans('https://f.open-meteo.com/x', place, 'hourly=rain', [2015, 2016, 2017, 2018, 2019, 2020, 2021].map(year)));
    expect(got.map(Boolean)).toEqual([false, false, false, false, false, true, true]);
  });
});
