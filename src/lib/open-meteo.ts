// One door to Open-Meteo for the whole page. The free service refuses a visitor who has more than a handful of requests
// open on one of its servers at once (429 "Too many concurrent requests"), whatever they cost, so requests wait their
// turn here: a few at a time per server, shared by the chart, the card, the map and the scores.
const PER_HOST = 3;
// How long each try may go without an answer. Now and then a connection hangs, and a browser takes half a minute to give
// up on it, while a new one usually goes straight through. Later tries wait longer, in case the service is just slow.
const PATIENCE = [8_000, 15_000, 30_000];

type Queue = { running: number; waiting: (() => void)[] };
const queues = new Map<string, Queue>();

async function inTurn<T>(host: string, job: () => Promise<T>): Promise<T> {
  const q = queues.get(host) ?? queues.set(host, { running: 0, waiting: [] }).get(host)!;
  if (q.running >= PER_HOST) await new Promise<void>((go) => q.waiting.push(go));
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

/** fetch, dropped if no answer has begun in time. How long the rest then takes is up to the visitor's connection. */
async function begin(url: string, within: number): Promise<Response> {
  const drop = new AbortController();
  const timer = setTimeout(() => drop.abort(), within);
  try {
    return await fetch(url, { signal: drop.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * JSON, or null if it can't be had. "Too many at once", network slips and hung requests are retried after a short, growing
 * pause; the per-minute limit waits for the next clock minute, when it resets; hourly and daily limits and bad requests
 * give up. A request keeps its turn until the whole answer is in: the service counts it as open until then.
 */
export async function getJSON(url: string, tries = 4): Promise<any> {
  const host = new URL(url).host;
  for (let i = 0; i < tries; i++) {
    let pause = 500 * 2 ** i * (0.8 + Math.random() * 0.4);
    try {
      const { ok, status, body } = await inTurn(host, async () => {
        const res = await begin(url, PATIENCE[Math.min(i, PATIENCE.length - 1)]);
        return { ok: res.ok, status: res.status, body: res.ok ? await res.json() : await res.json().catch(() => null) };
      });
      if (ok) return body;
      if (status === 429) {
        const reason = String(body?.reason ?? '');
        if (/minut/i.test(reason)) pause = 60_000 - (Date.now() % 60_000) + 500 + Math.random() * 1000;
        else if (!/concurrent/i.test(reason)) return null;
      } else if (status < 500) return null;
    } catch {}
    if (i < tries - 1) await sleep(pause);
  }
  return null;
}
