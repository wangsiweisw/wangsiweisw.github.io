// The night-sky card: wording (English and Chinese) and drawing, on the shared sheet from draw.ts.
import { clockFor } from './clock';
import type { Lang } from './fetch';
import { C, INNER, LAB, Sheet, r1, type Drawn, type Fonts, type Measure, type Units } from './draw';
import { CLEAR, type SkyData } from './sky';
import { T as W, dayLabel, disagreement, md, weekday } from './text';

const T = {
  en: {
    kicker: (place: string, today: string) => `${place} · Night sky · Forecast from ${md(today, 'en')}`,
    when: (d: string) => `Night of ${dayLabel(d, 'en')}`,
    noDark: "it doesn't get dark",
    na: 'no forecast this far out',
    odds: (p: number) =>
      p >= 95 ? 'almost certainly clear' : p <= 5 ? 'almost certainly clouded out' : `${p >= 75 ? 'good odds' : p >= 50 ? 'worth a try' : p >= 25 ? 'a long shot' : 'probably clouded out'}, ${p}% chance of clear sky`,
    best: (a: string, b: string, p: number) => (p < 25 ? `If you go: ${a} to ${b}` : `Best from ${a} to ${b}`),
    models: (list: string) => `Members with a clear sky in those hours: ${list}.`,
    layers: { low: 'What cloud there is sits low, and low cloud hides everything.', mid: 'What cloud there is sits at middle height, and that usually hides the stars.', high: 'What cloud there is is mostly high and thin: bright stars and bright meteors can still show through.' },
    moon: {
      none: 'There is next to no moonlight.',
      down: 'The Moon is below the horizon then.',
      up: (lit: number) => `The Moon, ${lit}% lit, is up then and will drown the faint stars and the Milky Way.`,
      thin: (lit: number) => `A thin Moon (${lit}% lit) is up then, not bright enough to spoil much.`,
    },
    dew: 'The air is close to its dew point, so expect dew on the lens.',
    frost: 'The air is close to its frost point, so expect frost on the lens.',
    better: (d: string, p: number) => `${dayLabel(d, 'en')} looks better: about ${p}%.`,
    tiles: { p: 'Chance of clear sky', best: 'Best hours', moon: 'Moon', air: 'Temperature then' },
    normal: (p: number) => `Usual this time of year ${p}%`,
    dark: (a: string, b: string) => `Dark from ${a} to ${b}`,
    rise: (t: string) => `rises ${t}`,
    set: (t: string) => `sets ${t}`,
    allNight: 'up all night',
    never: 'down all night',
    air: (wind: string, dew: string) => `wind ${wind} · dew point ${dew}`,
    nights: 'Which night? Chance it’s clear (%)',
    nightsSub: `A member counts as clear if at most ${CLEAR}% of the sky is covered for at least half of the dark hours. Bottom row: how much of the Moon is lit.`,
    hours: (d: string) => `Hour by hour, night of ${md(d, 'en')}`,
    hoursSub: `Share of each ensemble with at most ${CLEAR}% of the sky covered at that hour. The box marks the best hours.`,
    rows: { sky: 'Darkness', moon: 'Moonlight', lit: ['Moon', '% lit'], temp: 'Temp.', wind: 'Wind' },
    layerTitle: 'Where the cloud is (% covered)',
    layerSub: 'Each model’s main run. Low and middle cloud blocks the view; thin high cloud only dims it.',
    layerRows: ['High', 'Middle', 'Low'],
    loading: 'Loading cloud layers…',
    failed: "Couldn't load the cloud layers just now.",
    shower: {
      text: (name: string, peak: string, zhr: number) => `The ${name} peak around ${peak} local time. Under a perfect sky with the radiant overhead that means about ${zhr} meteors an hour; most people see far fewer.`,
      sharp: 'The peak lasts only a few hours.',
      radiant: (t: string, alt: number) => `The point they come from climbs highest around ${t} (${alt}° up): the higher it is, the more you see.`,
      low: 'The point they come from barely rises here, so expect few.',
    },
    foot: 'Data: Open-Meteo (ECMWF AIFS & IFS, 51 members each; NOAA GEFS, 31). Usual odds from ERA5, 20 years. Sun and Moon times are worked out here and good to a few minutes. Meteor showers: International Meteor Organization, 2027 calendar. Light pollution, fog and hills aren’t counted.',
  },
  zh: {
    kicker: (place: string, today: string) => `${place} · 观星 · ${md(today, 'zh')} 的预报`,
    when: (d: string) => `${dayLabel(d, 'zh')}晚上`,
    noDark: '整夜不黑',
    na: '预报还到不了',
    odds: (p: number) =>
      p >= 95 ? '几乎肯定是晴空' : p <= 5 ? '几乎肯定被云盖住' : `${p >= 75 ? '很有希望' : p >= 50 ? '值得一试' : p >= 25 ? '机会不大' : '多半被云盖住'}，${p}% 的把握是晴空`,
    best: (a: string, b: string, p: number) => (p < 25 ? `要去的话 ${a}–${b}` : `最佳 ${a}–${b}`),
    models: (list: string) => `那几个小时是晴空的成员比例：${list}。`,
    layers: { low: '有云的话主要是低云，会全部挡住。', mid: '有云的话主要是中云，多半会挡住星星。', high: '有云的话主要是薄薄的高云，亮星和亮流星还能透出来。' },
    moon: {
      none: '几乎没有月光。',
      down: '那时月亮在地平线下面。',
      up: (lit: number) => `那时月亮在天上，亮 ${lit}%，暗星和银河会被冲淡。`,
      thin: (lit: number) => `那时有一弯细月（亮 ${lit}%），影响不大。`,
    },
    dew: '气温很接近露点，镜头容易结露。',
    frost: '气温很接近霜点，镜头容易结霜。',
    better: (d: string, p: number) => `${dayLabel(d, 'zh')}晚上更好，大约 ${p}%。`,
    tiles: { p: '晴空的把握', best: '最佳时段', moon: '月亮亮度', air: '那时的气温' },
    normal: (p: number) => `往年这时候 ${p}%`,
    dark: (a: string, b: string) => `天黑 ${a}–${b}`,
    rise: (t: string) => `${t} 升起`,
    set: (t: string) => `${t} 落下`,
    allNight: '整夜都在天上',
    never: '整夜不在天上',
    air: (wind: string, dew: string) => `风 ${wind} · 露点 ${dew}`,
    nights: '哪天晚上去？晴空的概率（%）',
    nightsSub: `天黑以后至少一半时间云量不超过 ${CLEAR}%，就算这个成员那晚是晴的。最下面一行是月亮亮多少。`,
    hours: (d: string) => `${md(d, 'zh')} 晚上，逐小时`,
    hoursSub: `每套集合预报里，那个小时云量不超过 ${CLEAR}% 的成员比例。框出来的是最佳时段。`,
    rows: { sky: '天色', moon: '月光', lit: ['月亮', '亮多少 %'], temp: '气温', wind: '风' },
    layerTitle: '云在哪一层（云量 %）',
    layerSub: '每个模型的主预报。低云和中云会挡住视线，薄的高云只是让星星变暗。',
    layerRows: ['高云', '中云', '低云'],
    loading: '正在加载分层云量…',
    failed: '分层云量暂时没拿到。',
    shower: {
      text: (name: string, peak: string, zhr: number) => `${name}在当地时间 ${peak}前后极大。理想的黑天、辐射点在头顶时，每小时约 ${zhr} 颗，实际看到的通常少很多。`,
      sharp: '高峰只有几个小时。',
      radiant: (t: string, alt: number) => `辐射点 ${t} 前后升到最高（${alt}°），越高看到的越多。`,
      low: '辐射点在这里几乎升不起来，看不到多少。',
    },
    foot: '数据：Open-Meteo（ECMWF AIFS 和 IFS 各 51 个成员，NOAA GEFS 31 个）。往年：ERA5，20 年。日月时刻是现算的，误差几分钟。流星雨：国际流星组织 2027 年历。没有考虑光污染、雾和山的遮挡。',
  },
};

// from overcast paper to clear night
const NIGHT = ['#e9e4d9', '#c5c9d3', '#94a0bd', '#5d6e9d', '#31437d', '#16224f'];
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const shade = (f: number) => {
  const x = Math.max(0, Math.min(1, f)) * (NIGHT.length - 1);
  const i = Math.min(NIGHT.length - 2, Math.floor(x));
  const [a, b] = [hex(NIGHT[i]), hex(NIGHT[i + 1])];
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * (x - i))).join(',')})`;
};
const ink = (f: number) => (f >= 0.45 ? '#fff' : C.fg);

/** The Moon as it looks from the northern half of the world: lit on the right while it grows. */
function moonSvg(cx: number, cy: number, r: number, lit: number, waxing: boolean): string {
  const rx = r1(Math.abs(1 - 2 * lit) * r);
  const side = waxing ? 1 : 0;
  const inner = lit > 0.5 ? side : 1 - side;
  return (
    `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r}" fill="#4a4f63"/>` +
    `<path d="M${r1(cx)},${r1(cy - r)}A${r},${r} 0 0 ${side} ${r1(cx)},${r1(cy + r)}A${rx},${r} 0 0 ${inner} ${r1(cx)},${r1(cy - r)}Z" fill="#f6dc93"/>`
  );
}

export function renderSky(d: SkyData, lang: Lang, units: Units, measure: Measure, fonts: Fonts): Drawn {
  const L = T[lang];
  const s = new Sheet(lang, units, measure, fonts);
  const { out, text, para, panel, zh } = s;
  const { night, best } = d;

  const there = clockFor(d.tz, d.offset);
  /** "22:00" / "10 pm" at the place; minutes only when they matter */
  const clock = (ms: number) => {
    const iso = there.local(ms);
    const [h, m] = [Number(iso.slice(11, 13)), iso.slice(14, 16)];
    return zh ? `${iso.slice(11, 13)}:${m}` : `${h % 12 || 12}${m === '00' ? '' : `:${m}`} ${h < 12 ? 'am' : 'pm'}`;
  };
  const speed = (kmh: number) => (units === 'F' ? `${Math.round(kmh / 1.609344)} mph` : `${Math.round(kmh)} km/h`);
  const lit = Math.round(night.lit * 100);
  const inBest = (ms: number) => !!best && ms >= best.from && ms < best.to;
  const idx = night.hours.map((h, i) => (inBest(h.ms) ? i : -1)).filter((i) => i >= 0);
  const mean = (v: (number | null)[]) => {
    const ok = idx.map((i) => v[i]).filter((x): x is number => x != null);
    return ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null;
  };

  // --- wording ---
  const when = L.when(night.date);
  const colon = zh ? '：' : ': ';
  const headline = !night.dark.length ? [`${when}${colon}${L.noDark}`] : !best ? [`${when}${colon}${L.na}`] : [`${when}${colon}${L.odds(best.p)}`, L.best(clock(best.from), clock(best.to), best.p)];
  const lede: string[] = [];
  const then = d.models.map((m) => {
    const v = idx.map((i) => m.byHour[night.hours[i].ms]).filter((x) => x != null);
    return { name: m.name, p: v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null };
  });
  const known = then.filter((x): x is { name: string; p: number } => x.p != null);
  if (best) {
    lede.push(L.models(known.map((x) => `${x.name} ${x.p}%`).join(zh ? '、' : ', ')));
    lede.push(disagreement(known, lang));
    if (d.missing.length) lede.push(zh ? `${d.missing.join('、')} 这次没拿到，没有算进来。` : `${d.missing.join(' and ')} couldn't be loaded this time.`);
    if (d.runs) {
      const cover = (k: 'low' | 'mid' | 'high') => {
        const v = d.runs!.map((r) => mean(r[k])).filter((x): x is number => x != null);
        return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
      };
      // low and middle cloud hides the sky; only when there's little of either does it matter that the rest is thin
      const [low, mid] = [cover('low'), cover('mid')];
      if (Math.max(low, mid) >= 25) lede.push(L.layers[low >= mid ? 'low' : 'mid']);
      else if (cover('high') >= 25) lede.push(L.layers.high);
    }
    const up = idx.some((i) => night.hours[i].moon > 0);
    lede.push(lit < 5 ? L.moon.none : !up ? L.moon.down : lit < 25 ? L.moon.thin(lit) : L.moon.up(lit));
    const [t, td] = d.air ? [mean(d.air.temp), mean(d.air.dew)] : [null, null];
    if (t != null && td != null && t - td <= 2) lede.push(t <= 0 ? L.frost : L.dew);
    const pooled = (date: string) => {
      const v = d.models.map((m) => m.byNight[date]).filter((x) => x != null);
      return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
    };
    const here = pooled(night.date);
    const other = d.nights.filter((n) => n.date !== night.date && n.dark.length).map((n) => ({ date: n.date, p: pooled(n.date) ?? 0 }));
    const better = other.length ? other.reduce((a, b) => (b.p > a.p ? b : a)) : null;
    if (here != null && here < 60 && better && better.p >= here + 20) lede.push(L.better(better.date, better.p));
  }
  s.head(L.kicker(d.place.detail ? `${d.place.name} · ${d.place.detail}` : d.place.name, d.today), headline, lede.filter(Boolean).join(zh ? '' : ' '));

  // --- tiles ---
  if (best) {
    const [t, td, w] = d.air ? [mean(d.air.temp), mean(d.air.dew), mean(d.air.wind)] : [null, null, null];
    const { rise, set } = d.moon;
    const moonNote = [rise != null && L.rise(clock(rise)), set != null && L.set(clock(set))].filter(Boolean).join(zh ? '，' : ', ') || (night.moonUp > 0.5 ? L.allNight : L.never);
    const [a, b] = [clock(best.from), clock(best.to)];
    const short = (x: string) => (zh ? x.slice(0, 2) : x.split(' ')[0]);
    panel(when, null, (x) =>
      s.tiles(x, [
        [L.tiles.p, `${best.p}`, '%', d.normal == null ? '' : L.normal(d.normal)],
        [L.tiles.best, `${short(a)}–${short(b)}`, zh ? '点' : b.split(' ')[1], L.dark(clock(night.dark[0].ms), clock(night.dark.at(-1)!.ms + 3600_000))],
        [L.tiles.moon, `${lit}`, '%', moonNote],
        [L.tiles.air, t == null ? '–' : `${Math.round(s.temp(t))}`, t == null ? '' : `°${units}`, w == null || td == null ? '' : L.air(speed(w), s.deg(td))],
      ]),
    );
  }

  // --- a meteor shower, if one peaks about now ---
  if (d.shower && night.dark.length) {
    const { shower, peak, best: high, alt } = d.shower;
    // the sum behind it is good to an hour or so
    const p = Math.round(peak / 3600_000) * 3600_000;
    const words = [L.shower.text(shower.name[lang], `${dayLabel(there.local(p).slice(0, 10), lang)}${zh ? '' : ' '}${clock(p)}`, shower.zhr)];
    if (shower.sharp) words.push(L.shower.sharp);
    words.push(high && alt >= 12 ? L.shower.radiant(clock(high.ms), Math.round(alt)) : L.shower.low);
    panel(shower.name[lang], null, (x) => para(x, words.join(zh ? '' : ' '), 12, 19, INNER));
  }

  /** One cell of a strip. */
  const cell = (x: number, w: number, h: number, fill: string, label = '', color: string = C.fg, size = 9.5) => {
    out.push(`<rect x="${r1(x + 0.75)}" y="${r1(s.y)}" width="${r1(w - 1.5)}" height="${h}" rx="${Math.min(4, w / 5)}" fill="${fill}"/>`);
    if (label) text(x + w / 2, s.y + h / 2 + size * 0.36, label, size, { anchor: 'middle', fill: color, weight: 500 });
  };
  const label = (x: number, h: number, name: string, small?: string) => {
    text(x, s.y + (small ? h / 2 - 1 : h / 2 + 4), name, 11, { weight: 700 });
    if (small) text(x, s.y + h / 2 + 10, small, 8.5, { fill: C.muted });
  };
  const frame = (x: number, y: number, w: number, h: number) => out.push(`<rect x="${r1(x - 1)}" y="${r1(y)}" width="${r1(w + 2)}" height="${r1(h)}" rx="6" fill="none" stroke="${C.accent}" stroke-width="1.6"/>`);

  // --- which night ---
  panel(L.nights, L.nightsSub, (x) => {
    const cw = (INNER - LAB) / d.nights.length;
    d.nights.forEach((n, i) => {
      const o = { fill: n.date === night.date ? C.accent : C.muted, weight: n.date === night.date ? 700 : 400, anchor: 'middle' };
      text(x + LAB + cw * (i + 0.5), s.y + 10, weekday(n.date, lang).replace('周', ''), 10, o);
      text(x + LAB + cw * (i + 0.5), s.y + 23, md(n.date, 'zh'), 9.5, o);
    });
    s.y += 32;
    const top = s.y - 3;
    const h = 28;
    for (const m of d.models) {
      label(x, h, m.name, m.org[lang]);
      d.nights.forEach((n, i) => {
        const v = m.byNight[n.date];
        cell(x + LAB + cw * i, cw, h, v == null ? C.empty : shade(v / 100), v == null ? '–' : `${v}`, v == null ? C.muted : ink(v / 100), 10.5);
      });
      s.y += h + 2;
    }
    const mh = 30;
    label(x, mh, L.rows.lit[0], L.rows.lit[1]);
    d.nights.forEach((n, i) => {
      const cx = x + LAB + cw * (i + 0.5);
      out.push(moonSvg(cx, s.y + 11, 6, n.lit, n.waxing));
      text(cx, s.y + 28, `${Math.round(n.lit * 100)}`, 9, { anchor: 'middle', fill: C.muted });
    });
    s.y += mh + 2;
    frame(x + LAB + cw * d.nights.indexOf(night), top, cw, s.y - top + 1);
    s.y += 2;
  });

  // --- hour by hour ---
  const hoursAxis = (x: number, cw: number) => {
    const every = night.hours.length > 13 ? 2 : 1;
    night.hours.forEach((h, i) => {
      if (i % every) return;
      const n = Number(there.local(h.ms).slice(11, 13));
      text(x + LAB + cw * (i + 0.5), s.y + 10, zh ? `${n}` : `${n % 12 || 12}${n < 12 ? 'a' : 'p'}`, 9, { anchor: 'middle', fill: inBest(h.ms) ? C.accent : C.muted, weight: inBest(h.ms) ? 700 : 400 });
    });
    s.y += 16;
  };
  if (night.hours.length)
    panel(L.hours(night.date), L.hoursSub, (x) => {
      const cw = (INNER - LAB) / night.hours.length;
      hoursAxis(x, cw);
      const top = s.y - 3;
      label(x, 20, L.rows.sky);
      night.hours.forEach((h, i) => cell(x + LAB + cw * i, cw, 20, h.sun < -18 ? '#141c3d' : h.sun < -12 ? '#4b4a7a' : '#c98f86'));
      s.y += 22;
      label(x, 20, L.rows.moon);
      night.hours.forEach((h, i) => {
        const up = h.moon > 0;
        out.push(`<rect x="${r1(x + LAB + cw * i + 0.75)}" y="${r1(s.y)}" width="${r1(cw - 1.5)}" height="20" rx="${r1(Math.min(4, cw / 5))}" fill="${up ? '#f1cd6b' : C.empty}"${up ? ` opacity="${r1(0.25 + 0.75 * night.lit)}"` : ''}/>`);
      });
      s.y += 24;
      for (const m of d.models) {
        label(x, 26, m.name);
        night.hours.forEach((h, i) => {
          const v = m.byHour[h.ms];
          cell(x + LAB + cw * i, cw, 26, v == null ? C.empty : shade(v / 100), v == null ? '–' : `${v}`, v == null ? C.muted : ink(v / 100), 9);
        });
        s.y += 28;
      }
      if (idx.length) frame(x + LAB + cw * idx[0], top, cw * idx.length, s.y - top + 1);
      if (d.air) {
        s.y += 4;
        for (const [name, v] of [[`${L.rows.temp} °${units}`, d.air.temp.map((c) => c != null && Math.round(s.temp(c)))], [`${L.rows.wind} ${units === 'F' ? 'mph' : 'km/h'}`, d.air.wind.map((k) => k != null && Math.round(units === 'F' ? k / 1.609344 : k))]] as const) {
          text(x, s.y + 11, name, 9.5, { fill: C.muted });
          v.forEach((n, i) => text(x + LAB + cw * (i + 0.5), s.y + 11, n === false ? '–' : `${n}`.replace('-', '−'), 9, { anchor: 'middle' }));
          s.y += 16;
        }
      }
    });

  // --- cloud by layer ---
  if (night.hours.length)
    panel(L.layerTitle, d.runsStatus === 'loading' ? L.loading : d.runsStatus === 'failed' ? L.failed : L.layerSub, (x) => {
      if (!d.runs?.length) return;
      const cw = (INNER - LAB) / night.hours.length;
      hoursAxis(x, cw);
      const top = s.y - 2;
      d.runs.forEach((r, k) => {
        if (k) s.y += 6;
        [r.high, r.mid, r.low].forEach((v, j) => {
          if (!j) text(x, s.y + 12, r.name, 11, { weight: 700 });
          text(x + LAB - 8, s.y + 12, L.layerRows[j], 9, { fill: C.muted, anchor: 'end' });
          v.forEach((c, i) => cell(x + LAB + cw * i, cw, 16, c == null ? C.empty : shade(1 - c / 100), c == null ? '–' : `${Math.round(c)}`, c == null ? C.muted : ink(1 - c / 100), 8));
          s.y += 17.5;
        });
      });
      if (idx.length) frame(x + LAB + cw * idx[0], top, cw * idx.length, s.y - top);
      s.y += 2;
    });

  return s.finish(L.foot, W[lang].source, headline.join('. '));
}
