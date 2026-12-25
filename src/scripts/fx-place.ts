// The place the whole forecast page is about. The chart, the card, the map and the scores are separate scripts that start
// in no fixed order, so each asks here where to begin and then follows `fx-city`. (Announcing a shared link's place once,
// at the start, left whoever started later on the wrong city.)
import type { Place } from '../lib/forecast-card/fetch';
import { readLink } from '../lib/forecast-card/link';
import type { City } from './fx-data';

/** A searched or shared place, the way the page's parts know it. Its time zone comes later, with its forecast. */
export const cityOf = (p: Place): City => ({ id: `q${p.lat.toFixed(2)}_${p.lon.toFixed(2)}`, ...p });

/** Where a visit begins: the place in the link, or else the first city on the list. */
export function firstCity(search: string, listed: City[]): City {
  const { place } = readLink(search);
  return place ? cityOf(place) : listed[0];
}

let city: City | undefined;

/** Where the page is now: one object for everyone, so a time zone added to it reaches them all. */
export const currentCity = (): City =>
  (city ??= firstCity(location.search, JSON.parse(document.querySelector<HTMLElement>('forecast-lab')!.dataset.cities!)));

/** Take the whole page somewhere else. */
export function moveTo(c: City) {
  city = c;
  document.dispatchEvent(new CustomEvent('fx-city', { detail: c }));
}
