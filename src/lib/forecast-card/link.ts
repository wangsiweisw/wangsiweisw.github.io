// What a shared card link asks for: /forecast/?lat=…&lon=…&name=…&detail=…&mode=…&from=…&to=…&lang=…#card. Everything in
// it was typed by someone else, so names are only ever shown as text.
import type { Place } from './fetch';

/** What a card is about. */
export const MODES = ['weather', 'sky', 'back'] as const;
export type Mode = (typeof MODES)[number];

export const coords = (lat: number, lon: number) =>
  `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`;

const iso = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

export interface Link {
  place: Place | null;
  mode: Mode;
  from: string | null;
  to: string | null;
  zh: boolean;
}

export function readLink(search: string): Link {
  const q = new URLSearchParams(search);
  const lat = Number(q.get('lat'));
  const lon = Number(q.get('lon'));
  const ok = q.has('lat') && q.has('lon') && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  const from = iso(q.get('from')) ?? iso(q.get('date'));
  return {
    place: ok ? { name: q.get('name')?.slice(0, 80) || coords(lat, lon), detail: q.get('detail')?.slice(0, 80) || undefined, lat, lon } : null,
    mode: MODES.find((m) => m === q.get('mode')) ?? 'weather',
    from,
    to: from && (iso(q.get('to')) ?? from),
    zh: q.get('lang') === 'zh',
  };
}

export function writeLink(origin: string, l: { place: Place; mode: Mode; from: string; to: string; zh: boolean }): string {
  const u = new URL('/forecast/', origin);
  const set = (k: string, v: string | undefined) => v && u.searchParams.set(k, v);
  set('lat', l.place.lat.toFixed(3));
  set('lon', l.place.lon.toFixed(3));
  set('name', l.place.name);
  set('detail', l.place.detail);
  if (l.mode !== 'weather') set('mode', l.mode);
  set('from', l.from);
  if (l.to !== l.from) set('to', l.to);
  if (l.zh) set('lang', 'zh');
  u.hash = 'card';
  return u.toString();
}
