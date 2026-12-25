// One door to Open-Meteo for the whole page. The free service refuses a visitor who has more than a handful of requests
// open on one of its servers at once (429 "Too many concurrent requests"), whatever they cost, so requests wait their
// turn here: a few at a time per server, shared by the chart, the card, the map and the scores.
const PER_SERVER = 4;

/** Past weather and past forecasts have two names but one server, which counts them together. */
const serverOf = (url: string) => new URL(url).host.replace('previous-runs-api', 'archive-api');

type Queue = { running: number; waiting: (() => void)[] };
const queues = new Map<string, Queue>();

async function inTurn<T>(server: string, job: () => Promise<T>): Promise<T> {
  const q = queues.get(server) ?? queues.set(server, { running: 0, waiting: [] }).get(server)!;
  if (q.running >= PER_SERVER) await new Promise<void>((go) => q.waiting.push(go));
  else q.running++;
  try {
    return await job();
  } finally {
    // hand the slot straight to the next in line, or give it up
    const next = q.waiting.shift();
    if (next) next();
    else q.running--;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const listeners = new Set<(seconds: number) => void>();
/** Hear when the per-minute limit holds requests up, and for about how long: it can be most of a minute. */
export const onHold = (tell: (seconds: number) => void) => listeners.add(tell);

/**
 * JSON, or null if it can't be had. "Too many at once" and network slips are retried after a short, growing pause; the
 * per-minute limit waits for the next clock minute, when it resets; hourly and daily limits and bad requests give up.
 * A request keeps its turn until the whole answer is in: the service counts it as open until then.
 */
export async function getJSON(url: string, tries = 4): Promise<any> {
  const server = serverOf(url);
  for (let i = 0; i < tries; i++) {
    let pause = 500 * 2 ** i * (0.8 + Math.random() * 0.4);
    try {
      const { ok, status, body } = await inTurn(server, async () => {
        const res = await fetch(url);
        return { ok: res.ok, status: res.status, body: res.ok ? await res.json() : await res.json().catch(() => null) };
      });
      if (ok) return body;
      if (status === 429) {
        const reason = String(body?.reason ?? '');
        if (/minut/i.test(reason)) {
          pause = 60_000 - (Date.now() % 60_000) + 500 + Math.random() * 1000;
          listeners.forEach((tell) => tell(Math.ceil(pause / 5000) * 5));
        } else if (!/concurrent/i.test(reason)) return null;
      } else if (status < 500) return null;
    } catch {}
    if (i < tries - 1) await sleep(pause);
  }
  return null;
}

/** Spans of dates in one request: twenty past years come back in four. */
const SPANS = 5;

/**
 * The same question about one place for several spans of dates. One answer per span, in order; null where it can't be had.
 * Open-Meteo takes a list of places with dates for each, so the place is simply repeated. That counts the same towards
 * its limits, but four requests are back in half a second where twenty take one or two.
 */
export function getSpans(api: string, place: { lat: number; lon: number }, ask: string, spans: { start: string; end: string }[], get: (url: string) => Promise<any> = getJSON): Promise<any>[] {
  const answers: Promise<any>[] = [];
  for (let i = 0; i < spans.length; i += SPANS) {
    const some = spans.slice(i, i + SPANS);
    const list = (of: (s: (typeof some)[number]) => string | number) => some.map(of).join(',');
    const url = `${api}?latitude=${list(() => place.lat)}&longitude=${list(() => place.lon)}&timezone=auto&${ask}&start_date=${list((s) => s.start)}&end_date=${list((s) => s.end)}`;
    const got = get(url);
    // a single span comes back bare, several as a list
    answers.push(...some.map(async (_, k) => (some.length === 1 ? await got : ((await got)?.[k] ?? null))));
  }
  return answers;
}
