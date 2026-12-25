// Pieces that several panels of the weather card share: the header over a strip of days, snow depths in the reader's
// unit, and the frame around the picked days.
import type { CardData } from './fetch';
import { C, r1, type Sheet } from './draw';
import { md, weekday } from './text';

export const picked = (d: CardData) => (day: string) => day >= d.from && day <= d.to;

/** Weekday and date over each day's column; the picked days stand out. */
export function dayHeader(s: Sheet, d: CardData, x: number, lab: number, cw: number) {
  d.days.forEach((day, i) => {
    const cx = x + lab + cw * (i + 0.5);
    const pick = picked(d)(day);
    const o = { fill: pick ? C.accent : C.muted, weight: pick ? 700 : 400, anchor: 'middle' };
    s.text(cx, s.y + 10, weekday(day, s.lang).replace('周', ''), 10, o);
    s.text(cx, s.y + 23, md(day, 'zh'), 9.5, o);
  });
  s.y += 32;
}

/** A line around the picked days' columns, from `top` down `h`. */
export function dayFrame(s: Sheet, d: CardData, x: number, lab: number, cw: number, top: number, h: number) {
  const first = d.days.findIndex(picked(d));
  if (first >= 0)
    s.out.push(`<rect x="${r1(x + lab + cw * first - 1)}" y="${r1(top)}" width="${r1(cw * d.days.filter(picked(d)).length + 2)}" height="${r1(h)}" rx="6" fill="none" stroke="${C.accent}" stroke-width="1.6"/>`);
}

/** Snow depths: the unit, whole numbers, and a decimal only where it says something (small amounts). */
export function snowDepth(s: Sheet) {
  const inches = s.units === 'F';
  const depth = (cm: number) => (inches ? cm / 2.54 : cm);
  const whole = (cm: number) => `${Math.round(depth(cm))}`;
  return {
    unit: inches ? (s.zh ? '英寸' : 'in') : s.zh ? '厘米' : 'cm',
    whole,
    fine: (cm: number) => (depth(cm) < 9.95 ? `${r1(depth(cm))}` : whole(cm)),
  };
}
