// "Rain or snow, by elevation": in mountains, new snow at several heights around the place, each model on its own, and
// every day's snow line.
import type { CardData } from './fetch';
import { C, INNER, LAB, RAMP, r1, type Sheet } from './draw';
import { dayFrame, dayHeader, snowDepth } from './parts';
import { levels, snowTotals, waterTotals } from './snowline';
import { SNOW_CM, amountsSplit } from './stats';
import { T as W, dayLabel, md } from './text';

const T = {
  en: {
    title: 'Rain or snow, by elevation',
    sub: (when: string, unit: string, lapse: string) =>
      `New snow over ${when} (${unit}). Big number: the middle of that model's versions; small: its 10–90% range. The air is taken to cool ${lapse} and the same amount to fall at every height; up high it's often more.`,
    lapse: { F: '3.6°F per 1,000 ft', C: '6.5°C per 1,000 m' },
    here: 'Here',
    water: ['Rain + snow', 'as water'],
    line: (unit: string) => `Snow line each day (${unit}): snow above it, rain below`,
    key: 'Blue: the line is below here, so it snows here. A dash: little or nothing falls.',
    all: { snow: 'snow', rain: 'rain' },
    unit: { F: 'ft', C: 'm' },
  },
  zh: {
    title: '不同海拔，下雨还是下雪',
    sub: (when: string, unit: string, lapse: string) =>
      `${when}的新雪总量（${unit}）。大字是这个模型的中位数，小字是 10%–90% 的范围。按${lapse}推算，各个高度的降水量当作一样，高处实际往往更多。`,
    lapse: { F: '每升高 1000 英尺降 3.6°F ', C: '每升高 1000 米降 6.5°C ' },
    here: '这里',
    water: ['雨雪合计', '折成水'],
    line: (unit: string) => `每天的雪线（${unit}）：往上是雪，往下是雨`,
    key: '蓝色：雪线比这里低，这里下的是雪。短横线：基本不下。',
    all: { snow: '全雪', rain: '全雨' },
    unit: { F: '英尺', C: '米' },
  },
};

/** Draws the panel if the place is in mountains and any height may get snow; says whether it did. */
export function elevationPanel(s: Sheet, d: CardData): boolean {
  const land = d.terrain;
  const models = d.models.flatMap((m) => (m.wet ? [{ ...m, wet: m.wet }] : []));
  if (!land || !models.length) return false;
  const feet = s.units === 'F';
  const heights = levels(land, feet);
  const snow = heights.map((z) => models.map((m) => snowTotals(m.wet, land.here, z)));
  if (!snow.some((row) => row.some((a) => a[2] >= SNOW_CM))) return false;

  const L = T[s.lang];
  const { text, para, out } = s;
  const { unit, whole, fine } = snowDepth(s);
  const when = d.from === d.to ? dayLabel(d.from, s.lang) : `${md(d.from, s.lang)}–${md(d.to, s.lang)}`;
  s.panel(L.title, L.sub(when, unit, L.lapse[s.units]), (x) => {
    const cw = (INNER - LAB) / models.length;
    models.forEach((m, i) => text(x + LAB + cw * (i + 0.5), s.y + 11, m.name, 11, { anchor: 'middle', weight: 700 }));
    s.y += 18;
    const rowh = 36;
    heights.forEach((z, k) => {
      const own = z === land.here;
      text(x, s.y + (own ? 15 : 22), own ? L.here : s.height(z), 11.5, { weight: 700, fill: own ? C.accent : C.fg });
      if (own) text(x, s.y + 28, s.height(z, 10), 10, { fill: C.accent });
      snow[k].forEach((a, i) => {
        const cx = x + LAB + cw * i;
        const none = fine(a[1]) === '0';
        const shade = Math.min(10, Math.round(Math.sqrt(a[1] / 100) * 10));
        const ink = none ? C.muted : shade >= 5 ? '#fff' : C.fg;
        out.push(`<rect x="${r1(cx + 1)}" y="${r1(s.y)}" width="${r1(cw - 2)}" height="${rowh}" rx="5" fill="${none ? C.zero : RAMP[shade]}"/>`);
        const range = whole(a[0]) !== whole(a[2]) ? `${whole(a[0])}–${whole(a[2])}` : '';
        text(cx + cw / 2, s.y + (range ? 17 : 23), fine(a[1]), 13.5, { anchor: 'middle', weight: 700, fill: ink });
        if (range) text(cx + cw / 2, s.y + 30, range, 9.5, { anchor: 'middle', fill: ink });
      });
      if (own) out.push(`<rect x="${r1(x + LAB)}" y="${r1(s.y - 1)}" width="${r1(INNER - LAB)}" height="${rowh + 2}" rx="6" fill="none" stroke="${C.accent}" stroke-width="1.6"/>`);
      s.y += rowh + 3;
    });
    if (snow.some((row) => amountsSplit(row.map((a) => a[1])))) {
      para(x, W[s.lang].amountSplit, 11, 17, INNER, { fill: C.muted });
      s.y += 4;
    }
    text(x, s.y + 12, L.water[0], 10, { fill: C.muted });
    text(x, s.y + 24, L.water[1], 9, { fill: C.muted });
    const water = (mm: number) => (feet ? `${r1(mm / 25.4)}` : `${Math.round(mm)}`);
    models.forEach((m, i) => {
      const [lo, mid, hi] = waterTotals(m.wet);
      const cx = x + LAB + cw * (i + 0.5);
      text(cx, s.y + 12, `${water(mid)} ${feet ? (s.zh ? '英寸' : 'in') : s.zh ? '毫米' : 'mm'}`, 11, { anchor: 'middle', weight: 600 });
      text(cx, s.y + 24, `${water(lo)}–${water(hi)}`, 9, { anchor: 'middle', fill: C.muted });
    });
    s.y += 34;

    if (!models.some((m) => Object.keys(m.snowLine).length)) return;
    para(x, L.line(L.unit[s.units]), 12, 18, INNER, { weight: 600 });
    s.y += 6;
    const dw = (INNER - LAB) / d.days.length;
    dayHeader(s, d, x, LAB, dw);
    const top = s.y - 3;
    for (const m of models) {
      text(x, s.y + 17, m.name, 11, { weight: 700 });
      d.days.forEach((day, i) => {
        const z = m.snowLine[day];
        const cx = x + LAB + dw * i;
        const below = z != null && z < land.here;
        const label = z == null ? '–' : z < land.lo ? L.all.snow : z > land.hi ? L.all.rain : s.height(z).replace(/[^\d]/g, '');
        out.push(`<rect x="${r1(cx + 1)}" y="${r1(s.y)}" width="${r1(dw - 2)}" height="26" rx="4" fill="${z == null ? C.empty : below ? RAMP[6] : C.zero}"/>`);
        text(cx + dw / 2, s.y + 17, label, label.length > 4 ? 8.5 : 9.5, { anchor: 'middle', weight: 500, fill: z == null ? C.muted : below ? '#fff' : C.fg });
      });
      s.y += 28;
    }
    dayFrame(s, d, x, LAB, dw, top, s.y - top + 1);
    para(x, L.key, 9.5, 15, INNER, { fill: C.muted });
  });
  return true;
}
