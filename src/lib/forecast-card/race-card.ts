// The race-day card: wording (English and Chinese) and drawing, on the shared sheet from draw.ts.
import { HEAT_BANDS, adjustPace, heatBand } from '../running/heatAdjustment';
import type { Spread } from '../weather/climatology';
import { KM_PER_MILE, formatDuration, formatPace } from '../weather/units';
import { clockFor } from './clock';
import { C, INNER, LAB, RAMP, Sheet, r1, type Drawn, type Fonts, type Measure, type Units } from './draw';
import type { Lang } from './fetch';
import { DISTANCES, RACE_REACH, YEARS, type Distance, type RaceData, type Side } from './race';
import { daysBetween } from './stats';
import { T as W, dayLabel, disagreement, md } from './text';

const T = {
  en: {
    dist: { '5k': '5K', '10k': '10K', half: 'Half marathon', full: 'Marathon' } as Record<Distance, string>,
    kicker: (place: string, dist: string, from: string | null) => `${place} · Race day · ${dist}${from ? ` · Forecast from ${from}` : ''}`,
    head: (when: string, start: string, a: string, b: string, usual: boolean) => `${when}, ${start} start: ${usual ? 'usually ' : ''}${a}, ${b} by the finish`,
    fine: 'Cool enough: no need to slow down',
    cold: 'Cold, but no reason to change your pace',
    slow: (n: string, unit: string) => `Expect to run ${n} seconds slower per ${unit === 'mi' ? 'mile' : 'km'}`,
    slowPct: (n: string) => `Heat should slow you by about ${n}%`,
    never: 'Too hot and humid to race hard',
    temps: (list: string) => `Average over the race: ${list}.`,
    rain: (list: string) => `Chance of rain during it: ${list}.`,
    past: (n: number) => `usual ${n}%`,
    windy: (v: string) => `It could be windy, around ${v}.`,
    chill: (v: string) => `With the wind it will feel like ${v} at the start.`,
    dark: 'It will still be dark at the start.',
    hint: (n: number) => `The race is ${n} days off, so treat this as a hint and look again three or four days before.`,
    far: (n: number) => `The race is ${n} days off, too far for a forecast (they reach ${RACE_REACH}). This is what the same hours of the same week were like in the past 20 years.`,
    tiles: { t0: 'At the start', t1: 'At the finish', rain: 'Chance of rain', wind: 'Wind' },
    usual: (v: string) => `Usual ${v}`,
    range: (span: string) => `8 days in 10: ${span}`,
    pace: 'What it does to your pace',
    paceSub: (goal: string | null) =>
      `Mark Hadley's table: the higher temperature plus dew point, the slower. Small print: the 10–90% range.${goal ? ` Goal: ${goal}.` : ' Set a goal time above to see your own pace.'}`,
    cols: { t: 'Temp.', td: 'Dew point', pct: 'Slower by', pace: 'Pace', finish: 'Finish' },
    none: '0%',
    stop: 'ease off',
    pastRow: ['Usual', '20 years'],
    hours: 'Hour by hour',
    hoursSub: 'The box marks the race. Each number is the middle of that model’s versions, or the share of them with rain.',
    hoursUsual: 'The box marks the race. The middle of the past 20 years, and the share of days with rain.',
    rows: { temp: 'Temperature', rain: 'Chance of rain (%)', wind: 'Wind' },
    years: 'The same hours in past years',
    yearsSub: 'Each bar is one year: the coolest to the warmest of the seven days around race day, with a dot at the middle.',
    now: 'This time',
    loading: (n: number) => (n ? `Loading past years: ${n} of ${YEARS} so far…` : 'Loading past years…'),
    failed: "Couldn't load past years just now.",
    foot: 'Data: Open-Meteo (ECMWF AIFS & IFS, 51 members each; NOAA GEFS, 31). Past years: ERA5 reanalysis. Pace: Mark Hadley’s temperature and dew point table, for continuous runs; a rule of thumb, not medical advice. Hills and shade aren’t counted.',
  },
  zh: {
    dist: { '5k': '5 公里', '10k': '10 公里', half: '半马', full: '全马' } as Record<Distance, string>,
    kicker: (place: string, dist: string, from: string | null) => `${place} · 比赛日 · ${dist}${from ? ` · ${from} 的预报` : ''}`,
    head: (when: string, start: string, a: string, b: string, usual: boolean) => `${when}${start} 起跑：${usual ? '往年大约 ' : ''}${a}，跑完时 ${b}`,
    fine: '气温合适，不用调整配速',
    cold: '很冷，但配速不用调整',
    slow: (n: string, unit: string) => `每${unit === 'mi' ? '英里' : '公里'}大概要慢 ${n} 秒`,
    slowPct: (n: string) => `天热，大概会慢 ${n}%`,
    never: '又热又闷，不建议全力跑',
    temps: (list: string) => `比赛时段平均：${list}。`,
    rain: (list: string) => `途中下雨的可能：${list}。`,
    past: (n: number) => `往年 ${n}%`,
    windy: (v: string) => `风可能不小，${v} 左右。`,
    chill: (v: string) => `起跑时加上风，体感大约 ${v}。`,
    dark: '起跑时天还没亮。',
    hint: (n: number) => `离比赛还有 ${n} 天，只能当大方向，提前三四天再看一次。`,
    far: (n: number) => `离比赛还有 ${n} 天，预报还到不了（最多 ${RACE_REACH} 天）。下面是过去 20 年同一周、同一时段的天气。`,
    tiles: { t0: '起跑时', t1: '跑完时', rain: '下雨的可能', wind: '风' },
    usual: (v: string) => `往年 ${v}`,
    range: (span: string) => `八成的日子在 ${span}`,
    pace: '对配速的影响',
    paceSub: (goal: string | null) => `Mark Hadley 的经验表：气温加露点越高，跑得越慢。小字是 10%–90% 的范围。${goal ? `目标：${goal}。` : '在上面填目标时间，就能看到自己的配速。'}`,
    cols: { t: '气温', td: '露点', pct: '慢多少', pace: '配速', finish: '完赛' },
    none: '0%',
    stop: '别硬跑',
    pastRow: ['往年同期', '20 年'],
    hours: '逐小时',
    hoursSub: '框出来的是比赛时段。气温和风是这个模型的中位数，下雨是有雨的成员比例。',
    hoursUsual: '框出来的是比赛时段。气温是过去 20 年的中位数，下雨是有雨的天数比例。',
    rows: { temp: '气温', rain: '下雨的可能（%）', wind: '风' },
    years: '往年同一时段的气温',
    yearsSub: '每根是一年：比赛日前后各三天里最凉到最热的，圆点是中位数。',
    now: '这次',
    loading: (n: number) => (n ? `正在加载往年数据：${YEARS} 年里已有 ${n} 年…` : '正在加载往年数据…'),
    failed: '往年数据暂时没拿到。',
    foot: '数据：Open-Meteo（ECMWF AIFS 和 IFS 各 51 个成员，NOAA GEFS 31 个）。往年：ERA5 再分析。配速调整用 Mark Hadley 的气温加露点表，适用于连续跑，只是经验值，不是医疗建议。没有考虑坡度和树荫。',
  },
};

/** Wind chill, °C (the US and Canadian formula), where it applies. */
const chill = (t: number, kmh: number) => (t <= 10 && kmh > 4.8 ? 13.12 + 0.6215 * t - 11.37 * kmh ** 0.16 + 0.3965 * t * kmh ** 0.16 : null);

export function renderRace(d: RaceData, lang: Lang, units: Units, measure: Measure, fonts: Fonts): Drawn {
  const L = T[lang];
  const s = new Sheet(lang, units, measure, fonts);
  const { out, text, panel, zh } = s;
  const imperial = units === 'F';
  const unit = imperial ? 'mi' : 'km';
  const clock = clockFor(d.tz, d.offset);
  const speed = (kmh: number) => (imperial ? `${Math.round(kmh / KM_PER_MILE)} mph` : `${Math.round(kmh)} km/h`);
  const whole = (c: number) => `${Math.round(s.temp(c))}`.replace('-', '−');
  const deg = (c: number) => `${whole(c)}°`;
  /** "12–16°", but "−5 to −2°": a dash next to a minus sign can't be read */
  const degs = (x: Spread) => {
    const [a, b] = [whole(x.p10), whole(x.p90)];
    return a === b ? `${a}°` : `${a}${/−/.test(a + b) ? (zh ? ' 到 ' : ' to ') : '–'}${b}°`;
  };
  const start = zh ? d.race.start : ((h, m) => `${h % 12 || 12}${m === '00' ? '' : `:${m}`} ${h < 12 ? 'am' : 'pm'}`)(Number(d.race.start.slice(0, 2)), d.race.start.slice(3));
  const goalPace = d.race.goal && d.race.goal / DISTANCES[d.race.dist];
  const lead = daysBetween(d.today, d.date);

  // every model counts alike, whatever the number of its members
  const mid = (f: (x: Side) => number) => {
    const from = d.models.length ? d.models.map((m) => m.side) : d.past ? [d.past] : [];
    const v = from.map(f).filter(Number.isFinite);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
  };
  const usual = !d.models.length;
  const [t0, t1, wind, score, rain] = [mid((x) => x.t0.p50), mid((x) => x.t1.p50), mid((x) => x.wind.p50), Math.round(mid((x) => x.score.p50)), Math.round(mid((x) => x.rain))];

  /** "5–9" seconds slower per km or mile, for a goal pace */
  const seconds = (pct: [number, number]) => {
    const per = goalPace! * (imperial ? KM_PER_MILE : 1);
    const [a, b] = pct.map((p) => Math.round((per * p) / 100));
    return a === b ? `${a}` : `${a}–${b}`;
  };
  const band = heatBand(score);
  // half a percent or less is lost in the noise of a race
  const verdict = !band.pct ? L.never : band.pct[1] <= 0.5 ? (t0 <= -5 ? L.cold : L.fine) : goalPace ? L.slow(seconds(band.pct), unit) : L.slowPct(`${band.pct[0]}–${band.pct[1]}`);
  const headline = [L.head(dayLabel(d.date, lang), start, s.deg(t0).replace('-', '−'), s.deg(t1).replace('-', '−'), usual), verdict];
  const join = zh ? '、' : ', ';
  const felt = chill(t0, wind);
  const lede = usual
    ? [L.far(lead)]
    : [
        L.temps(d.models.map((m) => `${m.name} ${deg(m.side.t.p50)}`).join(join)),
        L.rain([...d.models.map((m) => `${m.name} ${m.side.rain}%`), ...(d.past ? [L.past(d.past.rain)] : [])].join(join)),
        disagreement(d.models.map((m) => ({ name: m.name, p: m.side.rain })), lang),
        d.missing.length ? (zh ? `${d.missing.join('、')} 这次没拿到，没有算进来。` : `${d.missing.join(' and ')} couldn't be loaded this time.`) : '',
      ];
  if (wind >= 25) lede.push(L.windy(speed(wind)));
  if (felt != null && felt <= -5) lede.push(L.chill(s.deg(felt).replace('-', '−')));
  if (d.darkStart) lede.push(L.dark);
  if (!usual && lead > 4) lede.push(L.hint(lead));
  s.head(L.kicker(d.place.detail ? `${d.place.name} · ${d.place.detail}` : d.place.name, L.dist[d.race.dist], usual ? null : md(d.today, lang)), headline, lede.filter(Boolean).join(zh ? '' : ' '));

  // --- tiles ---
  const P = d.past;
  panel(`${dayLabel(d.date, lang)} · ${start}`, d.pastStatus === 'loading' ? L.loading(P?.years.length ?? 0) : d.pastStatus === 'failed' ? L.failed : null, (x) =>
    s.tiles(x, [
      [L.tiles.t0, whole(t0), `°${units}`, P ? (usual ? L.range(degs(P.t0)) : L.usual(deg(P.t0.p50))) : ''],
      [L.tiles.t1, whole(t1), `°${units}`, P ? (usual ? L.range(degs(P.t1)) : L.usual(deg(P.t1.p50))) : ''],
      [L.tiles.rain, `${rain}`, '%', P && !usual ? L.usual(`${P.rain}%`) : ''],
      [L.tiles.wind, speed(wind).split(' ')[0], speed(wind).split(' ')[1], P ? (usual ? L.range(`${speed(P.wind.p10).split(' ')[0]}–${speed(P.wind.p90).split(' ')[0]}`) : L.usual(speed(P.wind.p50))) : ''],
    ]),
  );

  // --- pace ---
  type Row = { name: string; org: string; side: Side; usual?: boolean };
  const table: Row[] = [...d.models.map((m) => ({ name: m.name, org: m.org[lang], side: m.side })), ...(P ? [{ name: L.pastRow[0], org: L.pastRow[1], side: P, usual: true }] : [])];
  panel(L.pace, L.paceSub(d.race.goal ? `${L.dist[d.race.dist]} ${formatDuration(d.race.goal)}` : null), (x) => {
    const cols = [L.cols.t, L.cols.td, L.cols.pct, ...(goalPace ? [L.cols.pace, L.cols.finish] : [])];
    const cw = (INNER - LAB) / cols.length;
    cols.forEach((c, i) => text(x + LAB + cw * (i + 0.5), s.y + 10, c, 10, { fill: C.muted, anchor: 'middle' }));
    s.y += 16;
    for (const { name, org, side, usual: dashed } of table) {
      const b = heatBand(side.score.p50);
      const [lo, hi] = [heatBand(side.score.p10), heatBand(side.score.p90)];
      const pct = (p: [number, number] | null) => (!p ? L.stop : p[1] === 0 ? L.none : `${p[0]}–${p[1]}%`);
      const paces = goalPace ? adjustPace(goalPace, side.score.p50) : null;
      const pace = (v: number) => formatPace(v, unit).split(' ')[0];
      const cells: [string, string][] = [
        [deg(side.t.p50), degs(side.t)],
        [deg(side.td.p50), degs(side.td)],
        [pct(b.pct), lo.index === hi.index ? '' : `${lo.pct?.[0] ?? 10}–${hi.pct?.[1] ?? '10+'}%`],
        ...((goalPace
          ? paces
            ? [
                [pace(paces[0]), pace(paces[0]) === pace(paces[1]) ? `/${unit}` : `–${pace(paces[1])}`],
                [formatDuration(paces[0] * DISTANCES[d.race.dist]), b.pct![1] === 0 ? '' : `–${formatDuration(paces[1] * DISTANCES[d.race.dist])}`],
              ]
            : [['–', ''], ['–', '']]
          : []) as [string, string][]),
      ];
      const h = 34;
      text(x, s.y + 14, name, 11, { weight: 700 });
      text(x, s.y + 27, org, 9, { fill: C.muted });
      cells.forEach(([main, small], i) => {
        const cx = x + LAB + cw * i;
        // the "slower by" column is shaded by how much
        const heat = i === 2 ? b.index / (HEAT_BANDS.length - 1) : 0;
        out.push(
          dashed
            ? `<rect x="${r1(cx + 1)}" y="${r1(s.y)}" width="${r1(cw - 2)}" height="${h}" rx="5" fill="none" stroke="${C.rule}" stroke-dasharray="3 2"/>`
            : `<rect x="${r1(cx + 1)}" y="${r1(s.y)}" width="${r1(cw - 2)}" height="${h}" rx="5" fill="${heat ? C.accent : C.zero}"${heat ? ` fill-opacity="${r1(0.15 + 0.6 * heat)}"` : ''}/>`,
        );
        const color = dashed ? C.muted : C.fg;
        text(cx + cw / 2, s.y + (small ? 15 : 21), main, 11.5, { anchor: 'middle', weight: 600, fill: color });
        if (small) text(cx + cw / 2, s.y + 28, small, 9.5, { anchor: 'middle', fill: color });
      });
      s.y += h + 3;
    }
  });

  // --- hour by hour ---
  panel(L.hours, usual ? L.hoursUsual : L.hoursSub, (x) => {
    const cw = (INNER - LAB) / d.hours.length;
    d.hours.forEach((ms, i) => {
      const h = Number(clock.local(ms).slice(11, 13));
      const on = ms + 3600_000 > d.from && ms < d.to;
      text(x + LAB + cw * (i + 0.5), s.y + 10, zh ? `${h}:00` : `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`, cw < 34 ? 8.5 : 10, { anchor: 'middle', fill: on ? C.accent : C.muted, weight: on ? 700 : 400 });
    });
    s.y += 16;
    const top = s.y;
    type Line = { name: string; vals: (number | null)[]; dashed?: boolean };
    const group = (title: string, rows: Line[], show: (v: number) => string, chance = false) => {
      text(x, s.y + 11, title, 9.5, { fill: C.muted });
      s.y += 16;
      for (const { name, vals, dashed } of rows) {
        text(x, s.y + 15, name, 10.5, { weight: 700, fill: dashed ? C.muted : C.fg });
        vals.forEach((v, i) => {
          const cx = x + LAB + cw * i;
          const fill = v == null || !Number.isFinite(v) ? C.empty : chance && v > 0 ? RAMP[Math.min(10, Math.round(v / 10))] : C.zero;
          out.push(
            dashed
              ? `<rect x="${r1(cx + 1)}" y="${r1(s.y)}" width="${r1(cw - 2)}" height="22" rx="4" fill="none" stroke="${C.rule}" stroke-dasharray="3 2"/>`
              : `<rect x="${r1(cx + 1)}" y="${r1(s.y)}" width="${r1(cw - 2)}" height="22" rx="4" fill="${fill}"/>`,
          );
          text(cx + cw / 2, s.y + 15, v == null || !Number.isFinite(v) ? '–' : show(v), 10.5, { anchor: 'middle', weight: dashed ? 400 : 500, fill: dashed ? C.muted : chance && v! >= 45 ? '#fff' : C.fg });
        });
        s.y += 24;
      }
    };
    const lines = (f: (h: { temp: number; wind: number; rain: number }) => number): Line[] => d.models.map((m) => ({ name: m.name, vals: m.hourly.map((h) => (h ? f(h) : null)) }));
    const past = (f: (h: NonNullable<RaceData['past']>['hourly'][number]) => number): Line[] => (P ? [{ name: L.pastRow[0], vals: P.hourly.map(f), dashed: true }] : []);
    group(`${L.rows.temp} (°${units})`, [...lines((h) => h.temp), ...past((h) => h.temp.p50)], deg);
    group(L.rows.rain, [...lines((h) => h.rain), ...past((h) => h.rain)], (v) => `${v}`, true);
    if (d.models.length) group(`${L.rows.wind} (${imperial ? 'mph' : 'km/h'})`, lines((h) => h.wind), (v) => speed(v).split(' ')[0]);
    const on = d.hours.map((ms, i) => (ms + 3600_000 > d.from && ms < d.to ? i : -1)).filter((i) => i >= 0);
    out.push(`<rect x="${r1(x + LAB + cw * on[0] - 1)}" y="${r1(top)}" width="${r1(cw * on.length + 2)}" height="${r1(s.y - top)}" rx="6" fill="none" stroke="${C.accent}" stroke-width="1.6"/>`);
    s.y += 2;
  });

  // --- the same week, year by year ---
  if (P?.years.length)
    panel(`${L.years} (°${units})`, L.yearsSub, (x) => {
      const left = 30;
      const right = usual ? 4 : 46;
      const H = 120;
      const t = usual ? null : mid((m) => m.t.p50);
      const all = [...P.years.flatMap((y) => [y.lo, y.hi]), ...(t == null ? [] : [t])].map(s.temp);
      const step = imperial ? 10 : 5;
      const [lo, hi] = [Math.floor(Math.min(...all) / step) * step, Math.ceil(Math.max(...all) / step) * step];
      const y0 = s.y + 6;
      const yy = (v: number) => y0 + ((hi - v) / (hi - lo || 1)) * H;
      const cw = (INNER - left - right) / P.years.length;
      for (let g = lo; g <= hi; g += step) {
        out.push(`<line x1="${r1(x + left)}" x2="${r1(x + INNER - right)}" y1="${r1(yy(g))}" y2="${r1(yy(g))}" stroke="${C.rule}"/>`);
        text(x + left - 6, yy(g) + 3.5, `${g}°`.replace('-', '−'), 9.5, { fill: C.muted, anchor: 'end' });
      }
      P.years.forEach((v, i) => {
        const cx = x + left + cw * (i + 0.5);
        const [a, b] = [yy(s.temp(v.hi)), yy(s.temp(v.lo))];
        out.push(`<rect x="${r1(cx - 3)}" y="${r1(a)}" width="6" height="${r1(Math.max(6, b - a))}" rx="3" fill="${C.bar}" fill-opacity="0.35"/>`);
        out.push(`<circle cx="${r1(cx)}" cy="${r1(yy(s.temp(v.mid)))}" r="4" fill="${C.bar}" stroke="${C.box}" stroke-width="2"/>`);
        if (i % 5 === (P.years.length - 1) % 5) text(cx, y0 + H + 15, `${v.year}`, 9.5, { fill: C.muted, anchor: 'middle' });
      });
      if (t != null) {
        const y = yy(s.temp(t));
        out.push(`<line x1="${r1(x + left)}" x2="${r1(x + INNER - right + 4)}" y1="${r1(y)}" y2="${r1(y)}" stroke="${C.muted}" stroke-width="1.5" stroke-dasharray="6 4"/>`);
        text(x + INNER - right + 8, y - 3, L.now, 9.5, { fill: C.muted });
        text(x + INNER - right + 8, y + 10, deg(t), 12.5, { weight: 700 });
      }
      s.y = y0 + H + 20;
    });

  return s.finish(L.foot, W[lang].source, headline.join('. '));
}
