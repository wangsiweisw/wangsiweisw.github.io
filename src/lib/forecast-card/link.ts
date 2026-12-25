// What a shared card link asks for: /forecast/?lat=…&lon=…&name=…&detail=…&from=…&to=…&lang=…#card. Everything in it was
// typed by someone else, so names are only ever shown as text.
import type { Place } from './fetch';

export const coords = (lat: number, lon: number) =>
  `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`;

const iso = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

export function readLink(search: string): { place: Place | null; from: string | null; to: string | null; zh: boolean } {
  const q = new URLSearchParams(search);
  const lat = Number(q.get('lat'));
  const lon = Number(q.get('lon'));
  const ok = q.has('lat') && q.has('lon') && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  const from = iso(q.get('from')) ?? iso(q.get('date'));
  return {
    place: ok ? { name: q.get('name')?.slice(0, 80) || coords(lat, lon), detail: q.get('detail')?.slice(0, 80) || undefined, lat, lon } : null,
    from,
    to: from && (iso(q.get('to')) ?? from),
    zh: q.get('lang') === 'zh',
  };
}
