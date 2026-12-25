// Drawing tools shared by every kind of forecast card. A card is one self-contained SVG string: the same SVG is shown on
// the page and rasterized for "Save image", so the two always match. SVG has no text wrapping, so lines are broken here
// with a measuring function.
import type { Lang } from './fetch';

export type Units = 'F' | 'C';
/** Width in px of `text` at `size` px; `face` picks the display or body font. */
export type Measure = (text: string, size: number, weight: number, face: 'display' | 'body') => number;
export type Fonts = { display: string; body: string };
export type Drawn = { svg: string; height: number };
type Ink = { weight?: number; fill?: string; anchor?: string; face?: 'display' | 'body' };

export const CARD_W = 440;
export const PAD = 20;
export const BOX = 14;
export const INNER = CARD_W - 2 * PAD - 2 * BOX;
/** Row labels take this much of a panel's width; the cells share the rest. */
export const LAB = 74;
export const C = {
  bg: '#f6f1e9',
  box: '#fbf8f2',
  fg: '#22201c',
  muted: '#6e675d',
  rule: '#e2d9cb',
  accent: '#b4532a',
  zero: '#efe9de',
  empty: '#f4f0e8',
  s1: '#2a78d6',
  s2: '#eb6834',
  bar: '#b4532a',
};
// one hue, light → dark, for chances (validated reference blue ramp)
export const RAMP = ['#cde2fb', '#b7d3f6', '#9ec5f4', '#86b6ef', '#6da7ec', '#5598e7', '#3987e5', '#2a78d6', '#256abf', '#1c5cab', '#184f95'];
const CJK = '"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Noto Sans CJK SC", "Microsoft YaHei", "WenQuanYi Zen Hei"';

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const r1 = (n: number) => Math.round(n * 10) / 10;

/** Break `text` into lines no wider than `max`: Chinese wraps between characters, other text between words. */
export function wrap(text: string, max: number, width: (s: string) => number): string[] {
  const toks = text.match(/[　-〿㐀-鿿＀-￯]|[^\s　-〿㐀-鿿＀-￯]+\s*|\s+/g) ?? [];
  const lines: string[] = [];
  let cur = '';
  for (const t of toks) {
    const noBreakBefore = /^[，。、；：！？）」』%]/.test(t);
    if (cur.trim() && !noBreakBefore && width(cur + t.trimEnd()) > max) {
      lines.push(cur.trimEnd());
      cur = t.trimStart();
    } else cur += t;
  }
  if (cur.trim()) lines.push(cur.trimEnd());
  return lines;
}

/** A card being drawn from the top down: `y` is where the next thing goes. */
export class Sheet {
  out: string[] = [];
  y = PAD;
  readonly zh: boolean;
  private body: string;
  private display: string;

  constructor(
    readonly lang: Lang,
    readonly units: Units,
    readonly measure: Measure,
    fonts: Fonts,
  ) {
    this.zh = lang === 'zh';
    this.body = `${fonts.body}, ${CJK}, system-ui, sans-serif`;
    this.display = this.zh ? this.body : `${fonts.display}, Georgia, serif`;
  }

  /** °C in the reader's unit. */
  temp = (c: number) => (this.units === 'F' ? (c * 9) / 5 + 32 : c);
  /** "46°F", and a difference like "3°F". */
  deg = (c: number) => `${Math.round(this.temp(c))}°${this.units}`;
  delta = (c: number) => `${Math.round(this.units === 'F' ? (c * 9) / 5 : c)}°${this.units}`;

  /** "5,500 ft" or "1700 m", rounded to `step` (500 ft or 100 m unless told otherwise). */
  height = (m: number, step = this.units === 'F' ? 500 : 100) => {
    const v = Math.round((this.units === 'F' ? m / 0.3048 : m) / step) * step;
    return this.units === 'F' ? `${v.toLocaleString('en-US')} ${this.zh ? '英尺' : 'ft'}` : `${v} ${this.zh ? '米' : 'm'}`;
  };

  text = (x: number, y: number, s: string, size: number, o: Ink = {}) => {
    this.out.push(
      `<text x="${r1(x)}" y="${r1(y)}" font-family="${esc(o.face === 'display' ? this.display : this.body)}" font-size="${size}" font-weight="${o.weight ?? 400}"` +
        ` fill="${o.fill ?? C.fg}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}>${esc(s)}</text>`,
    );
  };

  /** Wrapped text at `y`, which moves down past it. */
  para = (x: number, s: string, size: number, lh: number, max: number, o: Ink = {}) => {
    // Chinese is set in the body font throughout, headlines too
    const face = this.zh ? 'body' : (o.face ?? 'body');
    for (const line of wrap(s, max, (t) => this.measure(t, size, o.weight ?? 400, face))) {
      this.y += lh;
      this.text(x, this.y - (lh - size) / 2 - 2, line, size, o);
    }
  };

  /** A rounded panel; `draw` adds its contents and moves `y`. */
  panel = (title: string, sub: string | null, draw: (x: number) => void) => {
    this.y += 14;
    const top = this.y;
    const idx = this.out.length;
    this.y += BOX;
    this.para(PAD + BOX, title, 15, 21, INNER, { weight: 600 });
    if (sub) this.para(PAD + BOX, sub, 11, 16, INNER, { fill: C.muted });
    this.y += 8;
    draw(PAD + BOX);
    this.y += BOX - 2;
    this.out.splice(idx, 0, `<rect x="${PAD}" y="${top}" width="${CARD_W - 2 * PAD}" height="${this.y - top}" rx="14" fill="${C.box}" stroke="${C.rule}"/>`);
  };

  /** Two-by-two number tiles: label, value, unit, small print. */
  tiles = (x: number, tiles: [string, string, string, string][]) => {
    const tw = (INNER - 8) / 2;
    const th = 74;
    tiles.forEach(([label, val, unit, sub], i) => {
      const tx = x + (i % 2) * (tw + 8);
      const ty = this.y + Math.floor(i / 2) * (th + 8);
      this.out.push(`<rect x="${r1(tx)}" y="${ty}" width="${r1(tw)}" height="${th}" rx="10" fill="#fff" stroke="${C.rule}"/>`);
      this.text(tx + 10, ty + 18, label, 11, { fill: C.muted });
      this.text(tx + 10, ty + 48, val, 28, { weight: 700 });
      this.text(tx + 12 + this.measure(val, 28, 700, 'body'), ty + 48, unit, 13, { weight: 500 });
      if (sub) this.text(tx + 10, ty + 65, sub, 11, { fill: C.muted });
    });
    this.y += Math.ceil(tiles.length / 2) * (th + 8) - 8;
  };

  /** Where and when, the headline (second line in the accent color), and a few sentences. */
  head = (kicker: string, headline: string[], lede: string) => {
    const { zh } = this;
    this.para(PAD, kicker, 12, 17, CARD_W - 2 * PAD, { fill: C.muted });
    this.y += 4;
    headline.forEach((h, i) => this.para(PAD, h, zh ? 25 : 27, zh ? 34 : 33, CARD_W - 2 * PAD, { weight: zh ? 700 : 500, face: 'display', fill: i ? C.accent : C.fg }));
    this.y += 6;
    if (lede) this.para(PAD, lede, 13.5, 21, CARD_W - 2 * PAD, { fill: '#3d3a34' });
  };

  /** Small print and the address, then the finished SVG. `label` is what a screen reader says. */
  finish = (foot: string, source: string, label: string): Drawn => {
    this.y += 12;
    this.para(PAD, foot, 9.5, 14, CARD_W - 2 * PAD, { fill: C.muted });
    this.y += 2;
    this.para(PAD, source, 10, 14, CARD_W - 2 * PAD, { fill: C.accent, weight: 600 });
    this.y += PAD - 4;
    const height = Math.ceil(this.y);
    return {
      svg:
        // geometricPrecision: letters keep their true widths at any size, so lines end where they were measured to
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD_W} ${height}" width="${CARD_W}" height="${height}" text-rendering="geometricPrecision" role="img" aria-label="${esc(label)}">` +
        `<rect width="100%" height="100%" fill="${C.bg}"/>${this.out.join('')}</svg>`,
      height,
    };
  };
}
