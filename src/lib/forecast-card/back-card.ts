// The look-back card: wording (English and Chinese) and drawing, on the shared sheet from draw.ts. Forecasts from 7 days
// before to 1 day before, closing in (or not) on what happened.
import { BACK_LEADS, missBy, total, type BackData, type BackModel } from './back';
import { C, INNER, LAB, RAMP, Sheet, r1, type Drawn, type Fonts, type Measure, type Units } from './draw';
import type { Lang } from './fetch';
import { dayHeader, snowDepth } from './parts';
import { SNOW_CM, WET_MM, type MemberDay } from './stats';
import { T as W, dayLabel, md } from './text';

// the same colors these models have in the chart at the top of the page
const COLOR: Record<BackModel, string> = { aifs: '#b4532a', ifs: '#2f6db5', gfs: '#2a8a5a' };

const T = {
  en: {
    kicker: (place: string) => `${place} · Looking back at the forecasts`,
    dry: (when: string) => `${when}: it stayed dry`,
    wet: (when: string, water: string, snow: string) => `${when}: ${water} fell${snow ? `, ${snow} of new snow` : ''}`,
    lead: (n: number) => (n === 1 ? 'The day before' : `${n} days before`),
    rightDry: (l: string) => `${l}, every model said dry, and was right`,
    falseAlarm: (l: string, who: string) => `${l}, ${who} said rain or snow that never came`,
    allClose: (l: string) => `${l}, every model was close`,
    closest: (l: string, who: string) => `${l}, ${who} came closest`,
    under: (l: string) => `${l}, every model had too little`,
    over: (l: string) => `${l}, every model had too much`,
    split: (l: string, who: string) => `${l}, nobody got it right; ${who} missed by least`,
    path: (what: string, parts: string[], actual: string) => `${what}: ${parts.join(', ')}. It turned out ${actual}.`,
    pathPart: (n: number, range: string) => `${range} ${n === 1 ? 'the day before' : `${n} days before`}`,
    water: 'Rain and snow, as water',
    snow: 'New snow',
    temps: (n: number, list: string) => `Highs and lows forecast ${n} days before were off by ${list} on average.`,
    once: 'One stretch of days says little about which model is better; the Weather card has their record here.',
    provisional: "ERA5, the usual yardstick, hasn't reached these days yet, so this uses ECMWF's own analysis; look again in a week.",
    tiles: { water: 'Rain and snow (as water)', snow: 'New snow', wettest: 'Wettest day', his: 'Highs', los: 'Lows' },
    actually: 'What happened',
    saidThen: (n: number, range: string) => `${range} forecast ${n === 1 ? 'the day before' : `${n} days before`}`,
    leadPanel: (what: string, unit: string) => `${what}: forecast against actual (${unit})`,
    leadSub: 'Each day as forecast that many days before it, added up. Bold: closest at the time.',
    ahead: 'Days before',
    actual: 'Actual',
    tempPanel: (unit: string) => `Temperature: how far off (${unit})`,
    tempSub: 'Average miss of the daily highs and lows, by days before.',
    dayPanel: (n: number, unit: string) => `Day by day: actual, and as forecast ${n} days before (${unit})`,
    daySub: 'Rain and snow as water.',
    in: 'in',
    foot: 'Data: Open-Meteo. Forecasts: the main run of ECMWF AIFS and IFS and NOAA GFS (not the ensembles). Actual: ERA5 reanalysis or, for the last week or so, ECMWF’s high-resolution analysis; neither is a weather station. Snow is worked out the same way for both, from the wet-bulb temperature at this elevation, at 7 cm per 10 mm of water.',
  },
  zh: {
    kicker: (place: string) => `${place} · 回头看当时的预报`,
    dry: (when: string) => `${when}：实际基本没下`,
    wet: (when: string, water: string, snow: string) => `${when}：实际下了 ${water}${snow ? `，新雪 ${snow}` : ''}`,
    lead: (n: number) => `提前 ${n} 天`,
    rightDry: (l: string) => `${l}都说不下，说对了`,
    falseAlarm: (l: string, who: string) => `${l}，${who} 报了会下，结果没下`,
    allClose: (l: string) => `${l}，各模型都报得挺准`,
    closest: (l: string, who: string) => `${l}，${who} 报得最接近`,
    under: (l: string) => `${l}，各模型都报少了`,
    over: (l: string) => `${l}，各模型都报多了`,
    split: (l: string, who: string) => `${l}都没报准，${who} 差得最少`,
    path: (what: string, parts: string[], actual: string) => `${what}：${parts.join('，')}；实际 ${actual}。`,
    pathPart: (n: number, range: string) => `提前 ${n} 天报 ${range}`,
    water: '雨雪总量（折成水）',
    snow: '新雪',
    temps: (n: number, list: string) => `最高、最低气温，提前 ${n} 天报的平均差 ${list}。`,
    once: '只看这几天说明不了哪个模型更准，长期成绩在「天气」卡片的最后一栏。',
    provisional: '用来对答案的 ERA5 还没更新到这几天，先用 ECMWF 自己的分析场，过一周再来看会更准。',
    tiles: { water: '雨雪总量（折成水）', snow: '新雪', wettest: '下得最多的一天', his: '最高', los: '最低' },
    actually: '实际',
    saidThen: (n: number, range: string) => `提前 ${n} 天报 ${range}`,
    leadPanel: (what: string, unit: string) => `${what}：当时报的和实际（${unit}）`,
    leadSub: '每一天都取它前 N 天发布的预报，再加起来。粗体是当时最接近的。',
    ahead: '提前几天',
    actual: '实际',
    tempPanel: (unit: string) => `气温差了多少（${unit}）`,
    tempSub: '每天最高、最低气温和实际平均差多少，按提前几天分。',
    dayPanel: (n: number, unit: string) => `逐日：实际，和提前 ${n} 天报的（${unit}）`,
    daySub: '雨雪合计，折成水。',
    in: '英寸',
    foot: '数据：Open-Meteo。预报：ECMWF AIFS、IFS 和 NOAA GFS 的主预报（不是集合预报）。实际：ERA5 再分析，最近一周左右用 ECMWF 高分辨率分析场，都不是站点实测。两边的雪用同一套算法：按这里海拔的湿球温度分雨雪，10 毫米水折 7 厘米雪。',
  },
};

/** Round axis ticks from 0 past `max`: two to four of them. */
function ticks(max: number): number[] {
  const step = [1, 2, 5, 10].map((k) => k * 10 ** Math.floor(Math.log10(Math.max(max, 0.02) / 3))).find((k) => max / k <= 4)!;
  const out = [0];
  while (out.at(-1)! < max) out.push(+(out.at(-1)! + step).toFixed(4));
  return out;
}

export function renderBack(d: BackData, lang: Lang, units: Units, measure: Measure, fonts: Fonts): Drawn {
  const L = T[lang];
  const s = new Sheet(lang, units, measure, fonts);
  const { out, text, panel, para, zh } = s;
  const feet = units === 'F';
  const snow = snowDepth(s);
  const waterUnit = feet ? L.in : zh ? '毫米' : 'mm';
  const water = (mm: number) => (feet ? (mm < 25.4 ? (mm / 25.4).toFixed(2) : (mm / 25.4).toFixed(1)) : mm < 9.95 ? `${r1(mm)}` : `${Math.round(mm)}`);
  const single = d.from === d.to;
  const when = single ? dayLabel(d.from, lang) : `${md(d.from, lang)}–${md(d.to, lang)}`;

  const fell = total(d.actual, 'p')!;
  const snowed = total(d.actual, 'sn')!;
  const wet = fell >= WET_MM;
  const snowy = snowed >= SNOW_CM || d.models.some((m) => BACK_LEADS.some((n) => (total(m.byLead[n], 'sn') ?? 0) >= 2 * SNOW_CM));

  // --- wording: judged on forecasts made 3 days before, when most plans get settled ---
  const at = [3, 2, 5, 1, 7].find((n) => d.models.filter((m) => total(m.byLead[n], 'p') != null).length >= 2) ?? 1;
  const said = d.models.flatMap((m) => {
    const p = total(m.byLead[at], 'p');
    return p == null ? [] : [{ name: m.name, p, off: Math.abs(p - fell) }];
  });
  const names = (v: { name: string }[]) => v.map((x) => x.name).join(zh ? '、' : ' and ');
  const judge = () => {
    const l = L.lead(at);
    if (!said.length) return [];
    if (!wet) {
      const wrong = said.filter((x) => x.p >= 2 * WET_MM);
      return [wrong.length ? L.falseAlarm(l, names(wrong)) : L.rightDry(l)];
    }
    const close = said.filter((x) => x.off <= Math.max(2, 0.2 * fell));
    if (close.length === said.length) return [L.allClose(l)];
    if (close.length) return [L.closest(l, names(close))];
    if (said.every((x) => x.p < fell)) return [L.under(l)];
    if (said.every((x) => x.p > fell)) return [L.over(l)];
    return [L.split(l, said.reduce((a, b) => (b.off < a.off ? b : a)).name)];
  };
  const headline = [wet ? L.wet(when, `${water(fell)} ${waterUnit}`, snowed >= SNOW_CM ? `${snow.fine(snowed)} ${snow.unit}` : '') : L.dry(when), ...judge()];
  /** "35–50 mm 7 days before, 40–66 mm 3 days before, …" */
  const path = (what: string, key: 'p' | 'sn', show: (v: number) => string, unit: string, actual: number) => {
    const parts = [7, 3, 1].flatMap((n) => {
      const v = d.models.map((m) => total(m.byLead[n], key)).filter((x): x is number => x != null);
      if (!v.length) return [];
      const [a, b] = [show(Math.min(...v)), show(Math.max(...v))];
      return [L.pathPart(n, `${a === b ? a : `${a}–${b}`} ${unit}`)];
    });
    return parts.length ? L.path(what, parts, `${show(actual)} ${unit}`) : '';
  };
  const misses = d.models.flatMap((m) => {
    const v = missBy(m.byLead[at], d.actual);
    return v == null ? [] : [`${m.name} ${(feet ? v * 1.8 : v).toFixed(1)}°${units}`];
  });
  const lede = [
    wet || said.some((x) => x.p >= WET_MM) ? path(L.water, 'p', water, waterUnit, fell) : '',
    snowy ? path(L.snow, 'sn', snow.fine, snow.unit, snowed) : '',
    misses.length ? L.temps(at, misses.join(zh ? '、' : ', ')) : '',
    d.provisional ? L.provisional : '',
    L.once,
  ];
  s.head(L.kicker(d.place.detail ? `${d.place.name} · ${d.place.detail}` : d.place.name), headline, lede.filter(Boolean).join(zh ? '' : ' '));

  // --- what happened ---
  const span = (v: number[]) => {
    const [a, b] = [Math.round(s.temp(Math.min(...v))), Math.round(s.temp(Math.max(...v)))];
    const n = (x: number) => `${x}`.replace('-', '−');
    return a === b ? n(a) : a < 0 ? `${n(a)}${zh ? ' 到 ' : ' to '}${n(b)}` : `${a}–${b}`;
  };
  const top = d.actual.reduce((best, x, i) => (x.p > d.actual[best].p ? i : best), 0);
  /** what the models had said, from the lowest to the highest of them */
  const before = (value: (days: (MemberDay | null)[]) => number[], show: (v: number) => string) => {
    const v = d.models.flatMap((m) => value(m.byLead[at]));
    const [a, b] = [show(Math.min(...v)), show(Math.max(...v))];
    return v.length ? L.saidThen(at, a === b ? a : `${a}–${b}`) : '';
  };
  const sum = (key: 'p' | 'sn') => (days: (MemberDay | null)[]) => [total(days, key)].filter((v): v is number => v != null);
  const temps = (key: 'tx' | 'tn') => {
    const v = d.models.flatMap((m) => m.byLead[at].flatMap((x) => (x ? [x[key]] : [])));
    return v.length ? L.saidThen(at, `${span(v)}°`) : '';
  };
  panel(single ? `${dayLabel(d.from, lang)} · ${L.actually}` : `${W[lang].onRange(d.from, d.to)} · ${L.actually}`, null, (x) =>
    s.tiles(x, [
      [L.tiles.water, water(fell), waterUnit, before(sum('p'), water)],
      snowy || single ? [L.tiles.snow, snow.fine(snowed), snow.unit, before(sum('sn'), snow.fine)] : [L.tiles.wettest, wet ? md(d.days[top], lang) : '–', '', wet ? `${water(d.actual[top].p)} ${waterUnit}` : ''],
      [L.tiles.his, span(d.actual.map((a) => a.tx)), `°${units}`, temps('tx')],
      [L.tiles.los, span(d.actual.map((a) => a.tn)), `°${units}`, temps('tn')],
    ]),
  );

  // --- forecasts closing in on what happened ---
  const left = LAB + 14;
  const right = 60;
  const px = (x: number, lead: number) => x + left + ((7 - lead) / 6) * (INNER - left - right);
  /** One row per model under the plot, each number below its day; the closest to `aim` in bold. */
  const rows = (x: number, value: (days: (MemberDay | null)[]) => number | null, show: (v: number) => string, aim: number) => {
    text(x, s.y + 10, L.ahead, 9.5, { fill: C.muted });
    for (const n of BACK_LEADS) text(px(x, n), s.y + 10, `${n}`, 9.5, { fill: C.muted, anchor: 'middle' });
    s.y += 16;
    const best = Object.fromEntries(BACK_LEADS.map((n) => [n, Math.min(...d.models.map((m) => value(m.byLead[n])).filter((v): v is number => v != null).map((v) => Math.abs(v - aim)))]));
    for (const m of d.models) {
      out.push(`<circle cx="${r1(x + 5)}" cy="${r1(s.y + 8)}" r="4.5" fill="${COLOR[m.key]}"/>`);
      text(x + 15, s.y + 12, m.name, 11, { weight: 700 });
      for (const n of BACK_LEADS) {
        const v = value(m.byLead[n]);
        text(px(x, n), s.y + 12, v == null ? '–' : show(v), 11, { anchor: 'middle', weight: v != null && Math.abs(v - aim) - best[n] < 1e-6 ? 700 : 400, fill: v == null ? C.muted : C.fg });
      }
      s.y += 18;
    }
  };
  const approach = (what: string, unit: string, key: 'p' | 'sn', actual: number, shown: (v: number) => number, show: (v: number) => string) =>
    panel(L.leadPanel(what, unit), L.leadSub, (x) => {
      const lines = d.models.map((m) => ({ m, pts: BACK_LEADS.flatMap((n) => { const v = total(m.byLead[n], key); return v == null ? [] : [[n, shown(v)] as const]; }) }));
      const marks = ticks(Math.max(shown(actual), ...lines.flatMap((l) => l.pts.map((p) => p[1]))) * 1.02);
      const H = 118;
      const y0 = s.y + 8;
      const yy = (v: number) => y0 + H * (1 - v / marks.at(-1)!);
      const [x0, x1] = [px(x, 7) - 12, px(x, 1) + 12];
      for (const t of marks) {
        out.push(`<line x1="${r1(x0)}" x2="${r1(x1)}" y1="${r1(yy(t))}" y2="${r1(yy(t))}" stroke="${C.rule}"/>`);
        text(x0 - 6, yy(t) + 3.5, `${t}`, 9.5, { fill: C.muted, anchor: 'end' });
      }
      const ya = yy(shown(actual));
      out.push(`<line x1="${r1(x0)}" x2="${r1(x1 + 6)}" y1="${r1(ya)}" y2="${r1(ya)}" stroke="${C.muted}" stroke-width="1.5" stroke-dasharray="6 4"/>`);
      for (const { m, pts } of lines) {
        out.push(`<polyline points="${pts.map(([n, v]) => `${r1(px(x, n))},${r1(yy(v))}`).join(' ')}" fill="none" stroke="${COLOR[m.key]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`);
        for (const [n, v] of pts) out.push(`<circle cx="${r1(px(x, n))}" cy="${r1(yy(v))}" r="4" fill="${COLOR[m.key]}" stroke="${C.box}" stroke-width="2"/>`);
      }
      text(x1 + 10, ya - 3, L.actual, 9.5, { fill: C.muted });
      text(x1 + 10, ya + 10, show(actual), 12.5, { weight: 700 });
      s.y = y0 + H + 8;
      rows(x, (days) => total(days, key), show, actual);
    });
  if (wet || d.models.some((m) => BACK_LEADS.some((n) => (total(m.byLead[n], 'p') ?? 0) >= WET_MM))) approach(L.water, waterUnit, 'p', fell, (mm) => (feet ? mm / 25.4 : mm), water);
  if (snowy) approach(L.snow, snow.unit, 'sn', snowed, (cm) => (feet ? cm / 2.54 : cm), snow.fine);

  panel(L.tempPanel(`°${units}`), L.tempSub, (x) => rows(x, (days) => missBy(days, d.actual), (v) => (feet ? v * 1.8 : v).toFixed(1), 0));

  // --- day by day ---
  if (!single && (wet || said.some((x) => x.p >= WET_MM)))
    panel(L.dayPanel(at, waterUnit), L.daySub, (x) => {
      const cw = (INNER - LAB) / d.days.length;
      dayHeader(s, { days: d.days, from: '', to: '' }, x, LAB, cw);
      const strip = (name: string, days: (MemberDay | null)[], real = false) => {
        text(x, s.y + 17, name, 11, { weight: 700, fill: real ? C.accent : C.fg });
        days.forEach((v, i) => {
          const cx = x + LAB + cw * i;
          // too little to show in the reader's unit is nothing
          const none = !v || v.p < (feet ? 0.127 : 0.1);
          const shade = v ? Math.min(10, Math.round(Math.sqrt(v.p / 40) * 10)) : 0;
          out.push(`<rect x="${r1(cx + 1)}" y="${r1(s.y)}" width="${r1(cw - 2)}" height="26" rx="4" fill="${!v ? C.empty : none ? C.zero : RAMP[shade]}"/>`);
          const label = !v ? '–' : none ? '0' : cw < 27 && feet ? (v.p / 25.4).toFixed(1) : water(v.p);
          text(cx + cw / 2, s.y + 17, label, cw < 27 ? 8.5 : 10.5, { anchor: 'middle', weight: 500, fill: none ? C.muted : shade >= 5 ? '#fff' : C.fg });
        });
        s.y += 28;
      };
      strip(L.actual, d.actual, true);
      out.push(`<rect x="${r1(x + LAB)}" y="${r1(s.y - 29)}" width="${r1(INNER - LAB)}" height="28" rx="6" fill="none" stroke="${C.accent}" stroke-width="1.6"/>`);
      s.y += 3;
      for (const m of d.models) strip(m.name, m.byLead[at]);
    });

  return s.finish(L.foot, W[lang].source, headline.join('. '));
}
