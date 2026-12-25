import { BRANDS } from './brands.js';
import { CURRENCY } from './config.js';
import { fromISO, dayNumber } from './schedule.js';

const moneyFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: CURRENCY });
export const money = (cents) => moneyFormat.format(cents / 100);

/** '12.99', '$1,299' or '12,99' to cents. Null if it isn't a price. */
export function parsePrice(text) {
  let t = text.trim().replace(/^\$/, '').trim();
  if (/^\d+,\d{2}$/.test(t)) t = t.replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(t)) t = t.replaceAll(',', '');
  if (!/^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(t)) return null;
  const cents = Math.round(Number(t) * 100);
  return cents <= 100000000 ? cents : null;
}

const dateFormat = (options) => {
  const f = new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' });
  return (iso) => {
    const { y, m, d } = fromISO(iso);
    return f.format(new Date(Date.UTC(y, m, d)));
  };
};
export const monthName = dateFormat({ month: 'long' });
export const longDate = dateFormat({ weekday: 'long', month: 'long', day: 'numeric' });
export const monthDay = dateFormat({ month: 'long', day: 'numeric' });
const weekdayName = dateFormat({ weekday: 'long' });
const shortDate = dateFormat({ month: 'short', day: 'numeric' });
const shortDateYear = dateFormat({ month: 'short', day: 'numeric', year: 'numeric' });

/** 'Tomorrow, Dec 18', 'Monday, Dec 21', 'Thursday, Mar 4, 2027'. */
export function friendlyDate(iso, today) {
  const away = dayNumber(iso) - dayNumber(today);
  const day = { '-1': 'Yesterday', 0: 'Today', 1: 'Tomorrow' }[away] ?? weekdayName(iso);
  const date = fromISO(iso).y === fromISO(today).y ? shortDate(iso) : shortDateYear(iso);
  return `${day}, ${date}`;
}

const CYCLES = {
  'week-1': 'Weekly', 'week-2': 'Every 2 weeks', 'month-1': 'Monthly',
  'month-3': 'Every 3 months', 'month-6': 'Every 6 months', 'year-1': 'Yearly',
};
export const CYCLE_OPTIONS = Object.entries(CYCLES);
export const cycleKey = (sub) => `${sub.interval_unit}-${sub.interval_count}`;
export const cycleLabel = (sub) => CYCLES[cycleKey(sub)] ?? `Every ${sub.interval_count} ${sub.interval_unit}s`;

// ---------- brand lookup ----------

const bySlug = new Map(BRANDS.map((b) => [b.slug, b]));
export const brandBySlug = (slug) => bySlug.get(slug) ?? null;

const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const KEYS = BRANDS.flatMap((brand) => [brand.name, ...(brand.aliases ?? [])].map((k) => ({ brand, key: normalize(k) })))
  .sort((a, b) => b.key.length - a.key.length);

/** The brand a name refers to: an exact match, or the longest brand it starts with ('Netflix family'). */
export function matchBrand(name) {
  const n = normalize(name);
  if (!n) return null;
  const hit = KEYS.find(({ key }) => key === n)
    ?? KEYS.find(({ key }) => key.length > 2 && n.startsWith(`${key} `));
  return hit?.brand ?? null;
}

/** Brands to offer while typing. With no text, the first few well-known ones. */
export function suggestBrands(text, limit = 12) {
  const n = normalize(text);
  if (!n) return BRANDS.filter((b) => POPULAR.has(b.slug));
  const found = new Set();
  for (const starts of [true, false]) {
    for (const { brand, key } of KEYS) {
      if (starts ? key.startsWith(n) : key.includes(` ${n}`)) found.add(brand);
    }
  }
  return [...found].slice(0, limit);
}
const POPULAR = new Set(['netflix', 'spotify', 'youtube', 'applemusic', 'icloud', 'amazonprime', 'hulu', 'hbomax',
  'openai', 'claude', 'notion', 'figma', 'dropbox', 'google', 'xbox', 'playstation']);
