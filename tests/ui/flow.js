// Clicks through the app like a person would. Open tests/ui/?run
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const lines = [];
let failed = 0;
function eq(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  lines.push(ok ? `ok    ${label}` : `FAIL  ${label}\n        got  ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`);
}
const names = () => $$('.list .row strong').map((e) => e.textContent);
const day = (label) => $(`.day[aria-label^="${label}"]`);
async function click(el) { el.click(); await wait(); }
async function type(selector, value) {
  const el = $(selector);
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  await wait();
}
const save = () => click($('dialog [type=submit]'));

async function run() {
  await wait(100);
  eq('uses its own schema', mock.schema, 'subscriptions');
  eq('month total', $('.total').textContent, '$70.96');
  eq('left to pay', $('.caption').textContent, 'Total this month · $58.97 left to pay');
  eq('upcoming by date', names(), ['Spotify', 'Figma', 'Dropbox', 'Netflix', 'Notion', 'Google One']);
  eq('calendar cells', $$('.day').length, 35);
  eq('today is marked', $('.today').textContent, '17');

  const sort = $('.sort select');
  sort.value = 'price'; sort.dispatchEvent(new Event('change')); await wait();
  eq('sort by price', names(), ['Netflix', 'Figma', 'Spotify', 'Dropbox', 'Notion', 'Google One']);
  sort.value = 'date'; sort.dispatchEvent(new Event('change')); await wait();

  await click($('[aria-label="Next month"]'));
  eq('January', [$('.month').textContent, $('.caption').textContent, $('.upcoming h2').textContent], ['January 2027', 'Total in January', 'January']);
  await click($('.month'));
  eq('back to today', $('.month').textContent, 'December 2026');

  // add from a day: brand is recognised, date is filled in
  await click(day('Friday, December 18'));
  eq('a day shows its payments', [$('.day-head').textContent, $$('.day-list .row').map((r) => r.textContent), $('.pin').textContent],
    ['December 18$12.99', ['Spotify$12.99'], '18']);
  await click($('.pin')); await wait(400);
  document.body.style.paddingBottom = '100vh';
  window.scrollTo(0, 150);
  await click(day('Friday, December 18'));
  eq('opening a day keeps the page where it was', window.scrollY, 150);
  await click($('.pin')); await wait(400);
  window.scrollTo(0, 0);
  document.body.style.paddingBottom = '';
  eq('tapping the date closes it', [$$('dialog').length, $$('.day.open').length], [0, 0]);
  await click(day('Friday, December 18'));
  await click($('dialog .row')); await wait(400);
  eq('a payment opens the editor', [$$('dialog').length, $('dialog #f-name').value], [1, 'Spotify']);
  await click($('dialog .text-btn'));
  await click(day('Saturday, December 19'));
  eq('empty day fills the date', $('#f-starts').value, '2026-12-19');
  await type('#f-name', 'hul');
  eq('suggestion', $$('.chip').map((c) => c.textContent), ['Hulu']);
  await click($('.chip'));
  eq('picked', $('#f-name').value, 'Hulu');
  await type('#f-price', 'abc');
  await save();
  eq('bad price is refused', $('dialog .error').textContent, 'Enter a price like 12.99.');
  await type('#f-price', '9.99');
  await save();
  eq('saved', [mock.rows.at(-1).icon, mock.rows.at(-1).price_cents, $('.total').textContent, $$('dialog').length], ['hulu', 999, '$80.95', 0]);

  // the on-screen keyboard: nothing opens it by itself, and it never hides the form
  document.head.append(Object.assign(document.createElement('style'), { textContent: '.sheet { animation: none !important }' }));
  await click($('[aria-label="Add subscription"]'));
  const sheet = $('dialog');
  eq('opens at the top, no keyboard', [document.activeElement === sheet, sheet.scrollTop], [true, 0]);
  const seen = (el) => {
    const { top, bottom } = el.getBoundingClientRect();
    return top >= $('.sheet-head').getBoundingClientRect().bottom - 1 && bottom <= visualViewport.height + 1;
  };
  for (const id of ['#f-name', '#f-price', '#f-ends', '#f-name']) {
    $(id).focus({ preventScroll: true });
    setKeyboard(340); await wait();
    eq(`keyboard leaves ${id} in view`, [seen($(id)), sheet.getBoundingClientRect().top >= 0, Math.round(sheet.getBoundingClientRect().bottom)], [true, true, innerHeight - 340]);
    setKeyboard(0); await wait();
  }
  eq('sheet returns to the bottom', Math.round(sheet.getBoundingClientRect().bottom), innerHeight);
  await click($('dialog .text-btn'));

  // no logo: a letter, and three on one day
  for (const name of ['Gym', '<b>Water</b>']) {
    await click($('[aria-label="Add subscription"]'));
    await type('#f-name', name); await type('#f-price', '5'); await type('#f-starts', '2026-12-18');
    await click($('.swatches button:nth-child(5)'));
    await save();
  }
  eq('letter tile', [mock.rows.at(-2).icon, mock.rows.at(-2).color], [null, '#30a46c']);
  eq('names are text, not HTML', names().includes('<b>Water</b>'), true);
  eq('count for 3 in a day', day('Friday, December 18').querySelector('.count').textContent, '3');
  await click(day('Friday, December 18'));
  eq('day total', [$$('dialog .row').length, $('.day-head strong').textContent], [3, '$22.99']);
  await click($('dialog .row')); await wait(400);
  eq('one of several opens the editor', [$$('dialog').length, $('dialog h2').textContent], [1, 'Edit']);
  await click($('dialog .text-btn'));

  // edit: yearly, end date
  const open = (name) => click($$('.upcoming .row').find((r) => r.textContent.includes(name)));
  await open('Gym');
  $('#f-cycle').value = 'year-1';
  await save();
  eq('yearly label', $$('.upcoming .row small').some((e) => e.textContent === 'Tomorrow, Dec 18 · Yearly'), true);
  await open('Gym');
  await type('#f-ends', '2026-12-01');
  await save();
  eq('end before start is refused', $('dialog .error').textContent, 'The end date is before the payment date.');
  await click($('dialog .text-btn'));
  await open('Netflix');
  await type('#f-ends', '2026-12-20');
  await save();
  eq('ended is gone from upcoming', names().includes('Netflix'), false);

  // offline
  mock.offline = true;
  await open('Hulu');
  await type('#f-price', '1');
  await save();
  eq('offline save fails clearly', $('dialog .error').textContent, 'You’re offline. Try again when you’re connected.');
  await click($('dialog .text-btn'));
  window.dispatchEvent(new Event('online')); await wait();
  eq('offline keeps data', [$('.notice').textContent, names().includes('Hulu')], ['Offline. Showing your last saved data.', true]);
  mock.offline = false;
  window.dispatchEvent(new Event('online')); await wait();
  eq('notice clears', $('.notice').hidden, true);

  // delete
  window.confirm = () => true;
  await open('Hulu');
  await click($('.btn-danger'));
  eq('deleted', [names().includes('Hulu'), mock.rows.some((r) => r.name === 'Hulu')], [false, false]);

  // sign out and in
  await click($('[aria-label="Account"]'));
  await click($('dialog .btn-quiet'));
  eq('signed out on this device only', [mock.signOutScope, Boolean($('.sign-in')), localStorage.getItem('subscriptions:data')], ['local', true, null]);
  await type('#email', 'test@example.com'); await type('#password', 'wrong');
  await click($('.sign-in .btn'));
  eq('wrong password', $('.error').textContent, 'Invalid login credentials');

  // sign up
  await click($('.sign-in .btn-quiet'));
  eq('sign up keeps the email', [$('.sign-in .btn').textContent, $('#email').value, $('#password').autocomplete], ['Create account', 'test@example.com', 'new-password']);
  await type('#password', 'right');
  await click($('.sign-in .btn'));
  eq('email already has an account', $('.error').textContent, 'That email already has an account. Sign in instead.');
  await type('#email', 'new@example.com');
  await click($('.sign-in .btn'));
  eq('asks to confirm the email', [$('.sign-in .caption').textContent, $('.sign-in .btn').textContent], ['Open the link we sent to new@example.com, then sign in.', 'Sign in']);
  eq('email link comes back here', mock.signUpRedirect, location.origin + location.pathname);

  await type('#email', 'test@example.com'); await type('#password', 'right');
  await click($('.sign-in .btn')); await wait();
  eq('signed in', Boolean($('.calendar')), true);
}

if (new URLSearchParams(location.search).has('run')) {
  try { await run(); } catch (err) { failed++; lines.push(`FAIL  ${err.stack}`); }
  const out = document.createElement('pre');
  out.id = 'out';
  out.textContent = `${lines.join('\n')}\n\n${lines.length - failed} passed, ${failed} failed`;
  document.body.replaceChildren(out);
}
