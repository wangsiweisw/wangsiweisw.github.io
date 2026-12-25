// Low-precision sun and moon positions (good to a fraction of a degree, plenty for "is it dark" and moon phase).
const RAD = Math.PI / 180;

/** days since J2000.0 */
const days = (ms: number) => ms / 864e5 - 10957.5;

/** Sun's elevation above the horizon in degrees. */
export function sunElevation(lat: number, lon: number, ms: number): number {
  const d = days(ms);
  const g = (357.529 + 0.98560028 * d) * RAD;
  const L = (280.459 + 0.98564736 * d) * RAD + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 3.6e-7 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ha = (18.697374558 + 24.06570982441908 * d) * 15 * RAD + lon * RAD - ra;
  return Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(ha)) / RAD;
}

/** Where the sun is directly overhead right now: [longitude, latitude] in degrees. */
export function subsolarPoint(ms: number): [number, number] {
  const d = days(ms);
  const g = (357.529 + 0.98560028 * d) * RAD;
  const L = (280.459 + 0.98564736 * d) * RAD + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 3.6e-7 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / RAD;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)) / RAD;
  const gmst = (18.697374558 + 24.06570982441908 * d) * 15;
  const lon = ((((ra - gmst) % 360) + 540) % 360) - 180;
  return [lon, dec];
}

/** How dark it is, 0 (sun up or civil twilight) → 1 (sun 15° or more below the horizon). */
export function darkness(lat: number, lon: number, ms: number): number {
  const t = Math.max(0, Math.min(1, (-6 - sunElevation(lat, lon, ms)) / 9));
  return t * t * (3 - 2 * t);
}

/** Moon's illuminated fraction (0–1) and whether it's waxing, from the Sun–Moon elongation. */
export function moonPhase(ms: number): { lit: number; waxing: boolean } {
  const d = days(ms);
  // mean elements (degrees)
  const Lm = 218.316 + 13.176396 * d; // moon mean longitude
  const Mm = (134.963 + 13.064993 * d) * RAD; // moon mean anomaly
  const Ms = (357.529 + 0.98560028 * d) * RAD; // sun mean anomaly
  const moonLon = Lm + 6.289 * Math.sin(Mm);
  const sunLon = 280.459 + 0.98564736 * d + 1.915 * Math.sin(Ms) + 0.02 * Math.sin(2 * Ms);
  const elong = ((((moonLon - sunLon) % 360) + 360) % 360) * RAD; // 0 new, 180 full
  return { lit: (1 - Math.cos(elong)) / 2, waxing: elong < Math.PI };
}

/** Altitude in degrees of a point at right ascension `ra` and declination `dec` (degrees). */
export function altitude(ra: number, dec: number, lat: number, lon: number, ms: number): number {
  const ha = (18.697374558 + 24.06570982441908 * days(ms)) * 15 * RAD + (lon - ra) * RAD;
  return Math.asin(Math.sin(lat * RAD) * Math.sin(dec * RAD) + Math.cos(lat * RAD) * Math.cos(dec * RAD) * Math.cos(ha)) / RAD;
}

/**
 * Moon's altitude in degrees above the horizon as seen from the ground (Meeus's largest terms, good to about 0.2°).
 * Zero is where it rises and sets: refraction and the Moon's nearness are already taken off.
 */
export function moonAltitude(lat: number, lon: number, ms: number): number {
  const T = days(ms) / 36525;
  const D = (297.8502 + 445267.1115 * T) * RAD; // elongation from the Sun
  const M = (357.5291 + 35999.0503 * T) * RAD; // Sun's anomaly
  const Mm = (134.9634 + 477198.8676 * T) * RAD; // Moon's anomaly
  const F = (93.2721 + 483202.0175 * T) * RAD; // distance from the node
  const l =
    218.3165 + 481267.8813 * T + 6.289 * Math.sin(Mm) + 1.274 * Math.sin(2 * D - Mm) + 0.658 * Math.sin(2 * D) + 0.214 * Math.sin(2 * Mm) - 0.186 * Math.sin(M) - 0.114 * Math.sin(2 * F);
  const b = 5.128 * Math.sin(F) + 0.281 * Math.sin(Mm + F) + 0.278 * Math.sin(Mm - F) + 0.173 * Math.sin(2 * D - F);
  const e = (23.4393 - 0.013 * T) * RAD;
  const [L, B] = [l * RAD, b * RAD];
  const ra = Math.atan2(Math.sin(L) * Math.cos(e) - Math.tan(B) * Math.sin(e), Math.cos(L)) / RAD;
  const dec = Math.asin(Math.sin(B) * Math.cos(e) + Math.cos(B) * Math.sin(e) * Math.sin(L)) / RAD;
  return altitude(ra, dec, lat, lon, ms) - 0.125;
}

/** Sun's longitude in degrees, counted from the equinox of 2000 like meteor tables do. */
export function solarLongitude(ms: number): number {
  const d = days(ms);
  const T = d / 36525;
  const g = (357.5291 + 35999.0503 * T) * RAD;
  const ofDate = 280.4665 + 36000.7698 * T + (1.9146 - 0.0048 * T) * Math.sin(g) + 0.02 * Math.sin(2 * g) - 0.0057;
  return (((ofDate - 1.39697 * T) % 360) + 360) % 360;
}

/** The moment nearest `ms` when the Sun stands at solar longitude `target` (equinox 2000). */
export function whenSunAt(target: number, ms: number): number {
  let t = ms;
  for (let i = 0; i < 6; i++) t += (((((target - solarLongitude(t)) % 360) + 540) % 360) - 180) * (365.2422 / 360) * 864e5;
  return t;
}
