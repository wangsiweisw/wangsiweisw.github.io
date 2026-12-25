// Local time at a place. Open-Meteo writes every time in an answer with one UTC offset, the one in force there today, so
// after a switch to or from summer time those hours are one off. This goes by the time zone's own rules instead.

export interface Clock {
  /** local time minus UTC at that moment, ms */
  offset(ms: number): number;
  /** wall-clock time there, "2026-12-24T22:00" */
  local(ms: number): string;
  /** the moment a wall-clock time stands for */
  utc(local: string): number;
}

const HOUR = 3600_000;

/** `seconds` is Open-Meteo's `utc_offset_seconds`, used when the browser doesn't know the zone. */
export function clockFor(tz: string | undefined, seconds = 0): Clock {
  let fmt: Intl.DateTimeFormat | null = null;
  try {
    if (tz)
      fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
  } catch {}
  const known = new Map<number, number>();
  const offset = (ms: number) => {
    if (!fmt) return seconds * 1000;
    // zones only change on a quarter hour, so one answer per quarter is enough
    const quarter = Math.floor(ms / (HOUR / 4)) * (HOUR / 4);
    if (!known.has(quarter)) {
      const p = Object.fromEntries(fmt.formatToParts(quarter).map((x) => [x.type, Number(x.value)]));
      known.set(quarter, Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - quarter);
    }
    return known.get(quarter)!;
  };
  return {
    offset,
    local: (ms) => new Date(ms + offset(ms)).toISOString().slice(0, 16),
    utc: (local) => {
      const wall = Date.parse(`${local}:00Z`);
      return wall - offset(wall - offset(wall - seconds * 1000));
    },
  };
}

/** An answer's hours as moments: UTC ms → index into its arrays. */
export function hourIndex(j: { hourly: { time: string[] }; utc_offset_seconds?: number }): Map<number, number> {
  const off = (j.utc_offset_seconds ?? 0) * 1000;
  return new Map(j.hourly.time.map((t, i) => [Date.parse(`${t}:00Z`) - off, i]));
}
