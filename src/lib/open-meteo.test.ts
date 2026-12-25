import { afterEach, describe, expect, it, vi } from 'vitest';
import { getJSON } from './open-meteo';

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

afterEach(() => vi.unstubAllGlobals());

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

  it('gives up at once on a spent daily limit', async () => {
    let n = 0;
    vi.stubGlobal('fetch', async () => (n++, new Response('{"reason":"Daily API request limit exceeded."}', { status: 429 })));
    expect(await getJSON('https://b.open-meteo.com/x')).toBe(null);
    expect(n).toBe(1);
  });
});
