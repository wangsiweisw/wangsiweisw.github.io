// The year's main meteor showers, from the International Meteor Organization's 2027 calendar, Table 5
// (https://www.imo.net/files/meteor-shower/cal2027.pdf). A shower peaks when the Sun reaches the same longitude each
// year, so the date for any year is worked out, not listed. Daytime showers are left out.
import type { Lang } from './fetch';
import { whenSunAt } from '../../scripts/astro';

export interface Shower {
  name: Record<Lang, string>;
  /** solar longitude of the peak, degrees (equinox 2000) */
  sun: number;
  /** where the meteors seem to come from: right ascension and declination, degrees */
  ra: number;
  dec: number;
  /** meteors an hour at the peak under a perfect sky with the radiant overhead */
  zhr: number;
  /** the peak is over within hours */
  sharp?: boolean;
}

export const SHOWERS: Shower[] = [
  { name: { en: 'Quadrantids', zh: '象限仪座流星雨' }, sun: 283.15, ra: 230, dec: 49, zhr: 80, sharp: true },
  { name: { en: 'April Lyrids', zh: '四月天琴座流星雨' }, sun: 32.32, ra: 271, dec: 34, zhr: 18 },
  { name: { en: 'Eta Aquariids', zh: '宝瓶座 η 流星雨' }, sun: 45.5, ra: 338, dec: -1, zhr: 50 },
  { name: { en: 'Southern Delta Aquariids', zh: '宝瓶座 δ 南流星雨' }, sun: 128, ra: 340, dec: -16, zhr: 25 },
  { name: { en: 'Perseids', zh: '英仙座流星雨' }, sun: 140, ra: 48, dec: 58, zhr: 110 },
  { name: { en: 'Orionids', zh: '猎户座流星雨' }, sun: 208, ra: 95, dec: 16, zhr: 20 },
  { name: { en: 'Leonids', zh: '狮子座流星雨' }, sun: 235.27, ra: 152, dec: 22, zhr: 15 },
  { name: { en: 'Geminids', zh: '双子座流星雨' }, sun: 262.2, ra: 112, dec: 33, zhr: 150 },
  { name: { en: 'Ursids', zh: '小熊座流星雨' }, sun: 270.7, ra: 217, dec: 76, zhr: 10 },
];

/** The strongest shower whose peak is within `within` hours of `ms`, with the time of that peak. */
export function showerNear(ms: number, within = 30): { shower: Shower; peak: number } | null {
  const near = SHOWERS.map((shower) => ({ shower, peak: whenSunAt(shower.sun, ms) })).filter((x) => Math.abs(x.peak - ms) <= within * 3600_000);
  return near.sort((a, b) => b.shower.zhr - a.shower.zhr)[0] ?? null;
}
