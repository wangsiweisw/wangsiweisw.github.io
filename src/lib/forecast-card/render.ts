// Draws the weather card (rain, snow, highs and lows for a day or a range) on the shared sheet from draw.ts.
import type { CardData, Lang } from './fetch';
import { C, INNER, LAB, RAMP, Sheet, r1, type Drawn, type Fonts, type Measure, type Units } from './draw';
import { LEADS, SNOW_CM, amountsSplit, daysBetween, type DayStat } from './stats';
import { T, dayLabel, md, seasonLabel, verdict, weekday } from './text';

export function renderCard(d: CardData, lang: Lang, units: Units, measure: Measure, fonts: Fonts): Drawn {
  const L = T[lang];
  const zh = lang === 'zh';
  const s = new Sheet(lang, units, measure, fonts);
  const { out, text, para, panel, temp } = s;
  const fmt = { temp: s.deg, delta: s.delta };
  const v = verdict(d, lang, fmt);

  // header
  const place = d.place.detail ? `${d.place.name} · ${d.place.detail}` : d.place.name;
  const lead = daysBetween(d.today, d.from);
  const inRange = (day: string) => day >= d.from && day <= d.to;
  s.head(`${place} · ${L.forecastFrom(d.today, lead)}`, v.headline, v.lede);

  // the day (or range) vs normal
  const climNote = d.climStatus === 'loading' ? L.climLoading : d.climStatus === 'failed' ? L.climFailed : null;
  const tilesPanel = (title: string, tiles: [string, string, string, string][]) =>
    panel(title, climNote, (x) => s.tiles(x, tiles));
  const t = d.atDay;
  const normal = d.clim?.[d.from];
  // snow gets its own tile and row wherever it's a real possibility, now or in a normal year
  const snowy =
    Math.max(...d.days.map((day) => d.pooled[day]?.pSnow ?? 0)) >= 5 ||
    Math.max(...d.days.map((day) => d.clim?.[day]?.pSnow ?? 0)) >= 5 ||
    (d.range?.pAnySnow ?? 0) >= 5 ||
    (d.climRange?.pAnySnow ?? 0) >= 5;
  const nl = (s: string) => (s ? `${L.tiles.normal} ${s}` : '');
  if (d.from === d.to && t) {
    tilesPanel(zh ? `${dayLabel(d.from, lang)}当天` : `On ${dayLabel(d.from, lang)}`, [
      [L.tiles.rain, `${t.pRain}`, '%', normal ? nl(`${normal.pRain}%`) : ''],
      snowy ? [L.tiles.snow, `${t.pSnow}`, '%', normal ? nl(`${normal.pSnow}%`) : ''] : [L.tiles.heavy, `${t.pHeavy}`, '%', normal ? nl(`${normal.pHeavy}%`) : ''],
      [L.tiles.hi, `${Math.round(temp(t.hi[1]))}`, `°${units}`, normal ? nl(fmt.temp(normal.hi)) : ''],
      [L.tiles.lo, `${Math.round(temp(t.lo[1]))}`, `°${units}`, normal ? nl(fmt.temp(normal.lo)) : ''],
    ]);
  } else if (d.from !== d.to && d.range) {
    const r = d.range;
    const c = d.climRange;
    const len = daysBetween(d.from, d.to) + 1;
    const span = d.days.filter(inRange).map((day) => d.pooled[day]).filter(Boolean);
    const range = (xs: number[]) => {
      const a = Math.round(Math.min(...xs));
      const b = Math.round(Math.max(...xs));
      return a === b ? `${a}` : `${a}–${b}`;
    };
    const wa = Math.round(r.rainDays[0]);
    const wb = Math.round(r.rainDays[2]);
    const R = L.rangeTiles;
    tilesPanel(L.onRange(d.from, d.to), [
      [R.anyRain, `${r.pAnyRain}`, '%', c ? nl(`${c.pAnyRain}%`) : ''],
      snowy
        ? [R.anySnow, `${r.pAnySnow}`, '%', c ? nl(`${c.pAnySnow}%`) : '']
        : [R.rainDays, wa === wb ? `${wa}` : `${wa}–${wb}`, R.of(len), c ? nl(c.rainDays.toFixed(1)) : ''],
      [R.his, range(span.map((s) => temp(s.hi[1]))), `°${units}`, c ? nl(fmt.temp(c.hi)) : ''],
      [R.los, range(span.map((s) => temp(s.lo[1]))), `°${units}`, c ? nl(fmt.temp(c.lo)) : ''],
    ]);
  }

  /** Weekday and date over each day's column; the picked days stand out. */
  const dayHeader = (x: number, lab: number, cw: number) => {
    d.days.forEach((day, i) => {
      const cx = x + lab + cw * (i + 0.5);
      const pick = inRange(day);
      const o = { fill: pick ? C.accent : C.muted, weight: pick ? 700 : 400, anchor: 'middle' };
      text(cx, s.y + 10, weekday(day, lang).replace('周', ''), 10, o);
      text(cx, s.y + 23, md(day, 'zh'), 9.5, o);
    });
    s.y += 32;
  };

  // chance strip: one row per model, plus normal
  const strip = (title: string, sub: string, field: 'pRain' | 'pSnow', climField: 'pRain' | 'pSnow') =>
    panel(title, sub, (x) => {
      const lab = LAB;
      const cw = (INNER - lab) / d.days.length;
      const rowh = 28;
      dayHeader(x, lab, cw);
      const rows: { name: string; org: string; vals: (number | null)[]; normal?: boolean }[] = d.models.map((m) => ({
        name: m.name,
        org: m.org[lang],
        vals: d.days.map((day) => m.byDay[day]?.[field] ?? null),
      }));
      if (d.clim) rows.push({ name: L.normalRow[0], org: L.normalRow[1], vals: d.days.map((day) => d.clim![day][climField]), normal: true });
      const i0 = d.days.findIndex(inRange);
      const n = d.days.filter(inRange).length;
      if (i0 >= 0)
        out.push(`<rect x="${r1(x + lab + cw * i0 - 1)}" y="${s.y - 3}" width="${r1(cw * n + 2)}" height="${rows.length * (rowh + 2) + 4}" rx="6" fill="none" stroke="${C.accent}" stroke-width="1.6"/>`);
      rows.forEach((row) => {
        text(x, s.y + 12, row.name, 11, { weight: 700 });
        text(x, s.y + 24, row.org, 9, { fill: C.muted });
        row.vals.forEach((val, i) => {
          const cx = x + lab + cw * i;
          if (row.normal) {
            out.push(`<rect x="${r1(cx + 1)}" y="${s.y}" width="${r1(cw - 2)}" height="${rowh}" rx="4" fill="none" stroke="${C.rule}" stroke-dasharray="3 2"/>`);
            text(cx + cw / 2, s.y + rowh / 2 + 4, String(val), 10.5, { fill: C.muted, anchor: 'middle' });
            return;
          }
          const fill = val == null ? '#f4f0e8' : val === 0 ? C.zero : RAMP[Math.min(10, Math.round(val / 10))];
          const ink = val != null && val >= 45 ? '#fff' : val ? C.fg : C.muted;
          out.push(`<rect x="${r1(cx + 1)}" y="${s.y}" width="${r1(cw - 2)}" height="${rowh}" rx="4" fill="${fill}"/>`);
          text(cx + cw / 2, s.y + rowh / 2 + 4, val == null ? '–' : String(val), 10.5, { fill: ink, anchor: 'middle', weight: 500 });
        });
        s.y += rowh + 2;
      });
    });

  const members = Math.max(...d.days.map((day) => d.pooled[day]?.n ?? 0));
  strip(L.stripTitle, climNote ?? L.stripSub(members), 'pRain', 'pRain');
  if (snowy) strip(L.snowTitle, L.snowSub, 'pSnow', 'pSnow');

  // how much snow, each model on its own: they can split into "none" and "plenty", and a pooled middle is a depth no
  // model forecasts. First the picked days' total, then every day's median with its 10–90% range below.
  if (d.models.some((m) => d.days.some((day) => (m.byDay[day]?.snow[2] ?? 0) >= SNOW_CM))) {
    const unit = units === 'F' ? (zh ? '英寸' : 'in') : zh ? '厘米' : 'cm';
    const depth = (cm: number) => (units === 'F' ? cm / 2.54 : cm);
    const whole = (cm: number) => `${Math.round(depth(cm))}`;
    // a decimal only where it says something: small amounts
    const fine = (cm: number) => (depth(cm) < 9.95 ? `${r1(depth(cm))}` : whole(cm));
    panel(L.amountTitle(unit), L.amountSub, (x) => {
      const lab = LAB;
      para(x, L.amountTotal(d.from === d.to ? dayLabel(d.from, lang) : L.rangeLabel(d.from, d.to)), 12, 18, INNER, { weight: 600, fill: C.accent });
      const totals = d.models.flatMap((m) => (m.range ? [{ name: m.name, cm: m.range.snowTotal }] : []));
      for (const { name, cm } of totals) {
        const [main, more] = L.amountLine(cm[1] >= SNOW_CM ? 'some' : cm[2] >= SNOW_CM ? 'little' : 'none', fine(cm[0]), fine(cm[1]), fine(cm[2]), unit);
        s.y += 20;
        text(x, s.y - 5, name, 12, { weight: 700 });
        text(x + lab, s.y - 5, main, 13, { weight: 700 });
        if (more) text(x + lab + measure(main, 13, 700, 'body') + 8, s.y - 5, more, 11, { fill: C.muted });
      }
      if (amountsSplit(totals.map((t) => t.cm[1]))) para(x, L.amountSplit, 11, 17, INNER, { fill: C.muted });
      s.y += 10;
      const cw = (INNER - lab) / d.days.length;
      const rowh = 34;
      dayHeader(x, lab, cw);
      d.models.forEach((m) => {
        text(x, s.y + 15, m.name, 11, { weight: 700 });
        text(x, s.y + 27, m.org[lang], 9, { fill: C.muted });
        d.days.forEach((day, i) => {
          const a = m.byDay[day]?.snow;
          const cx = x + lab + cw * i;
          // darker for deeper, 40 cm and up at the dark end
          const shade = a ? Math.min(10, Math.round(Math.sqrt(a[1] / 40) * 10)) : 0;
          const none = !a || fine(a[1]) === '0';
          const ink = none ? C.muted : shade >= 5 ? '#fff' : C.fg;
          out.push(`<rect x="${r1(cx + 1)}" y="${s.y}" width="${r1(cw - 2)}" height="${rowh}" rx="4" fill="${!a ? '#f4f0e8' : none ? C.zero : RAMP[shade]}"/>`);
          const span = a && whole(a[0]) !== whole(a[2]) ? `${whole(a[0])}–${whole(a[2])}` : '';
          text(cx + cw / 2, s.y + (span ? 15 : 21), a ? fine(a[1]) : '–', 10.5, { fill: ink, anchor: 'middle', weight: 600 });
          if (span) text(cx + cw / 2, s.y + 27, span, 8.5, { fill: ink, anchor: 'middle' });
        });
        s.y += rowh + 2;
      });
      const i0 = d.days.findIndex(inRange);
      const n = d.days.filter(inRange).length;
      if (i0 >= 0) {
        const hgt = d.models.length * (rowh + 2);
        out.push(`<rect x="${r1(x + lab + cw * i0 - 1)}" y="${s.y - hgt - 3}" width="${r1(cw * n + 2)}" height="${hgt + 4}" rx="6" fill="none" stroke="${C.accent}" stroke-width="1.6"/>`);
      }
    });
  }

  // highs and lows: median of everything, normal high as a tick
  panel(`${L.tempTitle} (°${units})`, L.tempSub, (x) => {
    const lab = LAB;
    const cw = (INNER - lab) / d.days.length;
    const stats = d.days.map((day) => d.pooled[day] as DayStat | undefined);
    const vals = stats.flatMap((s) => (s ? [temp(s.hi[1]), temp(s.lo[1])] : [])).concat(d.clim ? d.days.map((day) => temp(d.clim![day].hi)) : []);
    const step = units === 'F' ? 10 : 5;
    const lo = Math.floor(Math.min(...vals) / step) * step;
    const hi = Math.ceil(Math.max(...vals) / step) * step;
    const H = 130;
    const top = s.y + 20;
    const yy = (v: number) => top + ((hi - v) / (hi - lo || 1)) * (H - 34);
    for (let g = lo; g <= hi; g += step) {
      out.push(`<line x1="${x + lab - 6}" x2="${x + INNER}" y1="${r1(yy(g))}" y2="${r1(yy(g))}" stroke="${C.rule}"/>`);
      text(x + lab - 10, yy(g) + 3.5, `${g}°`, 9.5, { fill: C.muted, anchor: 'end' });
    }
    const frz = units === 'F' ? 32 : 0;
    if (frz > lo && frz < hi) {
      out.push(`<line x1="${x + lab - 6}" x2="${x + INNER}" y1="${r1(yy(frz))}" y2="${r1(yy(frz))}" stroke="#7aa9e0" stroke-dasharray="3 3"/>`);
      text(x, yy(frz) + 3.5, zh ? '结冰线' : 'Freezing', 9.5, { fill: '#4a7fbf' });
    }
    stats.forEach((s, i) => {
      const cx = x + lab + cw * (i + 0.5);
      const pick = inRange(d.days[i]);
      if (d.clim) {
        const n = yy(temp(d.clim[d.days[i]].hi));
        out.push(`<line x1="${r1(cx - 8)}" x2="${r1(cx + 8)}" y1="${r1(n)}" y2="${r1(n)}" stroke="${C.muted}" stroke-width="1.5"/>`);
      }
      if (!s) return;
      const a = yy(temp(s.hi[1]));
      const b = yy(temp(s.lo[1]));
      const tick = d.clim ? yy(temp(d.clim[d.days[i]].hi)) : a;
      out.push(`<rect x="${r1(cx - 4)}" y="${r1(a)}" width="8" height="${r1(Math.max(4, b - a))}" rx="4" fill="${C.bar}" opacity="${pick ? 1 : 0.75}"/>`);
      text(cx, Math.min(a, tick) - 5, String(Math.round(temp(s.hi[1]))), 10, { anchor: 'middle', weight: pick ? 700 : 500 });
      text(cx, b + 13, String(Math.round(temp(s.lo[1]))), 10, { anchor: 'middle', fill: C.muted });
    });
    s.y += H + 4;
  });

  // past accuracy at this spot, same season
  const scores = d.scores;
  const accSub =
    d.scoresStatus === 'loading' ? L.accLoading : d.scoresStatus === 'failed' ? L.accFailed : scores ? L.accSub(scores[0].days, seasonLabel(d, lang)) : L.accNone;
  panel(L.accTitle, accSub, (x) => {
    if (!scores) return;
    const H = 190;
    const left = 34;
    const right = 112;
    const top = s.y + 10;
    const lo = 40;
    const xx = (n: number) => x + left + ((n - 1) / 6) * (INNER - left - right);
    const yy = (v: number) => top + ((100 - v) / (100 - lo)) * (H - 40);
    // shade the leads this card's days sit at
    const l0 = Math.max(1, daysBetween(d.today, d.from));
    const l1 = Math.min(7, Math.max(1, daysBetween(d.today, d.to)));
    if (l0 <= 7) out.push(`<rect x="${r1(xx(l0) - 8)}" y="${top}" width="${r1(xx(l1) - xx(l0) + 16)}" height="${H - 40}" rx="6" fill="${C.accent}" fill-opacity="0.08"/>`);
    for (const g of [40, 60, 80, 100]) {
      out.push(`<line x1="${x + left}" x2="${r1(xx(7) + 8)}" y1="${r1(yy(g))}" y2="${r1(yy(g))}" stroke="${C.rule}"/>`);
      text(x + left - 6, yy(g) + 3.5, `${g}%`, 9.5, { fill: C.muted, anchor: 'end' });
    }
    LEADS.forEach((n) => text(xx(n), top + H - 26, String(n), 9.5, { fill: C.muted, anchor: 'middle' }));
    text((xx(1) + xx(7)) / 2, top + H - 12, L.accX, 10, { fill: C.muted, anchor: 'middle' });
    const base = Math.round(scores.reduce((a, r) => a + r.base, 0) / scores.length);
    if (base >= lo) {
      out.push(`<line x1="${x + left}" x2="${r1(xx(7))}" y1="${r1(yy(base))}" y2="${r1(yy(base))}" stroke="${C.s1}" stroke-opacity="0.6" stroke-dasharray="4 4"/>`);
    }
    type Pt = readonly [number, number, number];
    const lines = (
      [
        ['wetOk', C.s1, L.saidWet],
        ['dryOk', C.s2, L.saidDry],
      ] as const
    )
      .map(([key, color, label]) => ({
        color,
        label,
        pts: scores.filter((r) => r[key] != null).map((r) => [xx(r.lead), yy(r[key] as number), r[key] as number] as Pt),
      }))
      .filter((l) => l.pts.length);
    // labels go above the higher line and below the lower one, wherever the lines actually are
    const above = (l: (typeof lines)[number], i: number) => lines.every((o) => o === l || !o.pts[i] || l.pts[i][1] <= o.pts[i][1]);
    const legendY: number[] = [];
    // the lower line's legend is placed second, so it can be pushed clear of the higher one's
    [...lines]
      .sort((a, b) => a.pts.at(-1)![1] - b.pts.at(-1)![1])
      .forEach((l) => {
        out.push(`<polyline points="${l.pts.map((p) => `${r1(p[0])},${r1(p[1])}`).join(' ')}" fill="none" stroke="${l.color}" stroke-width="2"/>`);
        l.pts.forEach((p) => out.push(`<circle cx="${r1(p[0])}" cy="${r1(p[1])}" r="3.5" fill="${l.color}" stroke="${C.box}" stroke-width="2"/>`));
        const first = l.pts[0];
        const last = l.pts.at(-1)!;
        const upFirst = above(l, 0);
        const upLast = above(l, l.pts.length - 1);
        text(first[0] + 4, first[1] + (upFirst ? -8 : 16), `${first[2]}%`, 10, { weight: 700 });
        text(last[0] - 4, last[1] + (upLast ? -8 : 16), `${last[2]}%`, 10, { weight: 700, anchor: 'end' });
        let ly = last[1] + (upLast ? -10 : 10);
        if (legendY.length && ly - legendY[0] < 30) ly = legendY[0] + 30;
        legendY.push(ly);
        out.push(`<circle cx="${r1(last[0] + 14)}" cy="${r1(ly - 3.5)}" r="4" fill="${l.color}"/>`);
        text(last[0] + 21, ly, l.label[0], 10.5);
        text(last[0] + 21, ly + 13, l.label[1], 10.5);
      });
    if (base >= lo) text(x + left + 4, yy(lo) - 6, L.guess(base), 10, { fill: C.muted });
    s.y += H;
  });

  return s.finish(L.foot, L.source, v.headline.join('. '));
}
