// Works out which days a subscription is billed on.
// Dates are 'YYYY-MM-DD' strings, so they compare with < and > and never shift with
// the time zone. Months are 0-based, as in Date.

const pad = (n) => String(n).padStart(2, '0');
const DAY_MS = 86400000;

export const toISO = (y, m, d) => `${String(y).padStart(4, '0')}-${pad(m + 1)}-${pad(d)}`;

export function fromISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m: m - 1, d };
}

/** The local calendar day of a Date. */
export const localISO = (date = new Date()) => toISO(date.getFullYear(), date.getMonth(), date.getDate());

export const daysInMonth = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/** Whole days since 1970, for day arithmetic without daylight saving surprises. */
export function dayNumber(iso) {
  const { y, m, d } = fromISO(iso);
  return Date.UTC(y, m, d) / DAY_MS;
}

export function fromDayNumber(n) {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

/** 0 = Monday ... 6 = Sunday. */
export const weekday = (iso) => (((dayNumber(iso) + 3) % 7) + 7) % 7;

export function addMonths({ y, m }, n) {
  const total = y * 12 + m + n;
  return { y: Math.floor(total / 12), m: ((total % 12) + 12) % 12 };
}

/** Every payment date in a month, in order. */
export function paymentsInMonth(sub, y, m) {
  const first = toISO(y, m, 1);
  const last = toISO(y, m, daysInMonth(y, m));
  const active = (iso) => iso >= sub.starts_on && (!sub.ends_on || iso <= sub.ends_on);
  if (last < sub.starts_on || (sub.ends_on && first > sub.ends_on)) return [];

  if (sub.interval_unit === 'week') {
    const step = sub.interval_count * 7;
    const start = dayNumber(sub.starts_on);
    const from = Math.max(0, Math.ceil((dayNumber(first) - start) / step));
    const dates = [];
    for (let n = start + from * step; n <= dayNumber(last); n += step) dates.push(fromDayNumber(n));
    return dates.filter(active);
  }

  const anchor = fromISO(sub.starts_on);
  const step = sub.interval_count * (sub.interval_unit === 'year' ? 12 : 1);
  const elapsed = (y - anchor.y) * 12 + (m - anchor.m);
  if (elapsed < 0 || elapsed % step !== 0) return [];
  // Billed on the 31st? Shorter months are charged on their last day.
  const iso = toISO(y, m, Math.min(anchor.d, daysInMonth(y, m)));
  return active(iso) ? [iso] : [];
}

/** The first payment on or after `from`, or null if the subscription has ended. */
export function nextPayment(sub, from) {
  const start = from > sub.starts_on ? from : sub.starts_on;
  const months = sub.interval_unit === 'week'
    ? Math.ceil((sub.interval_count * 7) / 28) + 1
    : sub.interval_count * (sub.interval_unit === 'year' ? 12 : 1) + 1;
  for (let i = 0; i <= months; i++) {
    const { y, m } = addMonths(fromISO(start), i);
    const hit = paymentsInMonth(sub, y, m).find((iso) => iso >= start);
    if (hit) return hit;
  }
  return null;
}

/** All payments of all subscriptions in a month, by date then name: [{ sub, date }]. */
export function monthPayments(subs, y, m) {
  return subs
    .flatMap((sub) => paymentsInMonth(sub, y, m).map((date) => ({ sub, date })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.sub.name.localeCompare(b.sub.name));
}

export const sumCents = (payments) => payments.reduce((sum, p) => sum + p.sub.price_cents, 0);
