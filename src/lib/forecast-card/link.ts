// What a shared card link asks for: /forecast/?lat=…&lon=…&name=…&detail=…&mode=…&from=…&to=…&lang=…#card, and for a race
// also start=08:00&dist=half&goal=1:45:00. Everything in it was typed by someone else, so names are only ever shown as text.
import { formatDuration } from '../weather/units';
import type { Place } from './fetch';
import { DISTANCES, parseGoal, type Distance, type Race } from './race';

/** What a card is about. */
export const MODES = ['weather', 'sky', 'race', 'back'] as const;
export type Mode = (typeof MODES)[number];

export const coords = (lat: number, lon: number) =>
  `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`;

const iso = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

export interface Link {
  place: Place | null;
  mode: Mode;
  from: string | null;
  to: string | null;
  race: Race;
  zh: boolean;
}

/** An ordinary race, until the visitor says more. */
export const RACE: Race = { start: '08:00', dist: 'half', goal: null };

function readRace(q: URLSearchParams): Race {
  const start = q.get('start') ?? '';
  const dist = q.get('dist') as Distance;
  const race = { ...RACE, ...(/^([01]\d|2[0-3]):[0-5]\d$/.test(start) && { start }), ...(Object.hasOwn(DISTANCES, dist) && { dist }) };
  return { ...race, goal: parseGoal(q.get('goal') ?? '', race.dist) };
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
    race: readRace(q),
    zh: q.get('lang') === 'zh',
  };
}

export function writeLink(origin: string, l: { place: Place; mode: Mode; from: string; to: string; race: Race; zh: boolean }): string {
  const u = new URL('/forecast/', origin);
  const set = (k: string, v: string | undefined) => v && u.searchParams.set(k, v);
  set('lat', l.place.lat.toFixed(3));
  set('lon', l.place.lon.toFixed(3));
  set('name', l.place.name);
  set('detail', l.place.detail);
  if (l.mode !== 'weather') set('mode', l.mode);
  set('from', l.from);
  if (l.to !== l.from) set('to', l.to);
  if (l.mode === 'race') {
    set('start', l.race.start);
    set('dist', l.race.dist);
    set('goal', l.race.goal ? formatDuration(l.race.goal) : undefined);
  }
  if (l.zh) set('lang', 'zh');
  u.hash = 'card';
  return u.toString();
}
