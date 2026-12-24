import { addMonths, fromDayNumber, dayNumber, monthPayments, nextPayment, paymentsInMonth, sumCents, weekday } from '../js/schedule.js';
import { friendlyDate, matchBrand, money, parsePrice, suggestBrands } from '../js/format.js';
import { BRANDS } from '../js/brands.js';

const lines = [];
let failed = 0;
function eq(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  lines.push(ok ? `ok    ${label}` : `FAIL  ${label}\n        got  ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`);
}
const sub = (starts_on, interval_unit = 'month', interval_count = 1, ends_on = null, price_cents = 100, name = 'S') =>
  ({ starts_on, interval_unit, interval_count, ends_on, price_cents, name });
const DEC = 11;

// calendar basics
eq('Dec 1 2026 is a Tuesday', weekday('2026-12-01'), 1);
eq('Sunday is last', weekday('2026-12-06'), 6);
eq('weekday before 1970', weekday('1969-12-31'), 2);
eq('month arithmetic across years', [addMonths({ y: 2026, m: DEC }, 1), addMonths({ y: 2026, m: 0 }, -1)], [{ y: 2027, m: 0 }, { y: 2025, m: DEC }]);
eq('day number round trip', fromDayNumber(dayNumber('2028-02-29')), '2028-02-29');

// monthly
eq('monthly repeats', paymentsInMonth(sub('2026-01-18'), 2026, DEC), ['2026-12-18']);
eq('nothing before the first payment', paymentsInMonth(sub('2026-12-18'), 2026, 10), []);
eq('31st falls back to the last day', [1, 3, DEC].map((m) => paymentsInMonth(sub('2026-01-31'), 2026, m)[0]), ['2026-02-28', '2026-04-30', '2026-12-31']);
eq('every 3 months', [0, 1, 2, 3].map((m) => paymentsInMonth(sub('2026-10-05', 'month', 3), 2027, m).length), [1, 0, 0, 1]);

// yearly
eq('yearly only in its month', [paymentsInMonth(sub('2024-12-09', 'year'), 2026, DEC), paymentsInMonth(sub('2024-12-09', 'year'), 2026, 10)], [['2026-12-09'], []]);
eq('Feb 29 yearly', [paymentsInMonth(sub('2024-02-29', 'year'), 2027, 1), paymentsInMonth(sub('2024-02-29', 'year'), 2028, 1)], [['2027-02-28'], ['2028-02-29']]);

// weekly
eq('weekly', paymentsInMonth(sub('2026-12-03', 'week'), 2026, DEC), ['2026-12-03', '2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31']);
eq('every 2 weeks into the next year', paymentsInMonth(sub('2026-12-03', 'week', 2), 2027, 0), ['2027-01-14', '2027-01-28']);
eq('weekly across a clock change', paymentsInMonth(sub('2026-10-25', 'week'), 2026, 10), ['2026-11-01', '2026-11-08', '2026-11-15', '2026-11-22', '2026-11-29']);

// end dates
eq('end date is inclusive', paymentsInMonth(sub('2026-01-18', 'month', 1, '2026-12-18'), 2026, DEC), ['2026-12-18']);
eq('ended the day before', paymentsInMonth(sub('2026-01-18', 'month', 1, '2026-12-17'), 2026, DEC), []);
eq('ended weekly', paymentsInMonth(sub('2026-12-03', 'week', 1, '2026-12-12'), 2026, DEC), ['2026-12-03', '2026-12-10']);

// next payment
eq('next: today counts', nextPayment(sub('2026-01-17'), '2026-12-17'), '2026-12-17');
eq('next: rolls into next month', nextPayment(sub('2026-01-02'), '2026-12-17'), '2027-01-02');
eq('next: not started yet', nextPayment(sub('2027-03-04'), '2026-12-17'), '2027-03-04');
eq('next: yearly just paid', nextPayment(sub('2025-12-16', 'year'), '2026-12-17'), '2027-12-16');
eq('next: every 6 months', nextPayment(sub('2026-12-16', 'month', 6), '2026-12-17'), '2027-06-16');
eq('next: every 52 weeks', nextPayment(sub('2026-12-16', 'week', 52), '2026-12-17'), '2027-12-15');
eq('next: 31st from a short month', nextPayment(sub('2026-01-31'), '2026-02-28'), '2026-02-28');
eq('next: ended', nextPayment(sub('2026-01-02', 'month', 1, '2026-12-31'), '2026-12-17'), null);

// totals
const mixed = [sub('2026-01-20', 'month', 1, null, 1299, 'B'), sub('2026-12-01', 'week', 1, null, 500, 'A')];
eq('month total counts every weekly charge', sumCents(monthPayments(mixed, 2026, DEC)), 1299 + 5 * 500);
eq('sorted by date', monthPayments(mixed, 2026, DEC).map((p) => p.date.slice(8)), ['01', '08', '15', '20', '22', '29']);

// formatting
eq('money', [money(5897), money(123456), money(0)], ['$58.97', '$1,234.56', '$0.00']);
eq('prices', ['12.99', '$16', ' 1,299.50 ', '12,99', '.99', '5.', '0', '19.99'].map(parsePrice), [1299, 1600, 129950, 1299, 99, 500, 0, 1999]);
eq('bad prices', ['', 'abc', '-5', '1.234', '1e5', '.', '99999999'].map(parsePrice), Array(7).fill(null));
eq('friendly dates', ['2026-12-17', '2026-12-18', '2026-12-21', '2027-03-04'].map((d) => friendlyDate(d, '2026-12-17')), ['Today, Dec 17', 'Tomorrow, Dec 18', 'Monday, Dec 21', 'Thursday, Mar 4, 2027']);

// brands
const slug = (n) => matchBrand(n)?.slug ?? null;
eq('exact and alias', ['Netflix', 'spotify', 'ChatGPT Plus', 'iCloud', 'HBO', 'Disney+'].map(slug), ['netflix', 'spotify', 'openai', 'icloud', 'hbomax', null]);
eq('longest prefix wins', ['Netflix family', 'YouTube Music family', 'Proton VPN Plus'].map(slug), ['netflix', 'youtubemusic', 'protonvpn']);
eq('no accidental matches', ['Xylophone lessons', 'X ray club', 'Gym', '', 'Primer'].map(slug), Array(5).fill(null));
eq('suggestions', suggestBrands('spo').map((b) => b.slug), ['spotify']);
eq('slugs are unique', new Set(BRANDS.map((b) => b.slug)).size, BRANDS.length);

document.getElementById('out').textContent = `${lines.join('\n')}\n\n${lines.length - failed} passed, ${failed} failed`;
document.title = failed ? 'FAILED' : 'PASSED';
