// One door to Open-Meteo for the whole page. The free service refuses a visitor who has more than a handful of requests
// open on one of its servers at once (429 "Too many concurrent requests"), whatever they cost, so requests wait their
// turn here: a few at a time per server, shared by the chart, the card, the map and the scores.
const PER_HOST = 3;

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

/**
 * JSON, or null if it can't be had. "Too many at once" and network slips are retried after a short, growing pause; the
 * per-minute limit waits for the next clock minute, when it resets; hourly and daily limits and bad requests give up.
 */
export async function getJSON(url: string, tries = 4): Promise<any> {
  const host = new URL(url).host;
  for (let i = 0; i < tries; i++) {
    let pause = 500 * 2 ** i * (0.8 + Math.random() * 0.4);
    try {
      const res = await inTurn(host, () => fetch(url));
      if (res.ok) return await res.json();
      if (res.status === 429) {
        const reason = String((await res.json().catch(() => ({})))?.reason ?? '');
        if (/minut/i.test(reason)) pause = 60_000 - (Date.now() % 60_000) + 500 + Math.random() * 1000;
        else if (!/concurrent/i.test(reason)) return null;
      } else if (res.status < 500) return null;
    } catch {}
    if (i < tries - 1) await sleep(pause);
  }
  return null;
}
