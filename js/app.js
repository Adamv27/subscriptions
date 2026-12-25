import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, DB_SCHEMA } from './config.js';
import {
  addMonths, daysInMonth, fromISO, localISO, monthPayments, nextPayment, sumCents, toISO, weekday,
} from './schedule.js';
import {
  COLLAR, GROW_MS, SHRINK_MS, bubblePath, keyframes, shrink, spring,
} from './bubble.js';
import {
  brandBySlug, CYCLE_OPTIONS, cycleKey, cycleLabel, friendlyDate, longDate, matchBrand, money, monthDay, monthName,
  parsePrice, suggestBrands,
} from './format.js';
import { iconFromFile } from './image.js';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { detectSessionInUrl: false },
});
const table = () => sb.schema(DB_SCHEMA).from('subscriptions');
const COLUMNS = 'id,name,price_cents,interval_unit,interval_count,starts_on,ends_on,icon,color,custom_icon';

const app = document.getElementById('app');
const COLORS = ['#3a3a3c', '#e5484d', '#f76b15', '#e2a300', '#30a46c', '#0c8ce9', '#5b5bd6', '#c2458f'];
const CACHE_KEY = 'subscriptions:data';
const SORT_KEY = 'subscriptions:sort';
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const state = {
  user: null,     // { id, email }
  subs: null,     // null until the first load
  month: null,    // { y, m } being viewed, or null to follow today
  sort: localStorage.getItem(SORT_KEY) ?? 'date',
  notice: '',
};

// ---------- DOM helpers ----------

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(paths, attrs) {
  const el = document.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', 'aria-hidden': 'true', ...attrs })) el.setAttribute(k, v);
  for (const [d, fill] of paths) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    if (fill) path.setAttribute('fill', fill);
    el.append(path);
  }
  return el;
}

const ICONS = {
  left: ['m15 18-6-6 6-6'],
  right: ['m9 18 6-6-6-6'],
  down: ['m6 9 6 6 6-6'],
  plus: ['M12 5v14', 'M5 12h14'],
  user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4.5 20.5a7.5 7.5 0 0 1 15 0'],
};
const icon = (name, size = 22) => svg(ICONS[name].map((d) => [d]), {
  width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8,
  'stroke-linecap': 'round', 'stroke-linejoin': 'round',
});

/** The rounded square for a subscription: its own image, its logo, or its first letter. */
function tile({ name, icon: slug, color, custom_icon: image }) {
  const el = h('span', { class: 'tile', 'aria-hidden': 'true' });
  if (image) {
    el.style.background = '#fff';
    el.append(h('img', { src: image, alt: '' }));
    return el;
  }
  const brand = slug && brandBySlug(slug);
  el.style.background = brand ? brand.bg : color ?? COLORS[0];
  if (brand) {
    el.style.color = brand.fg;
    if (brand.bg === '#ffffff') el.classList.add('tile-light');
    el.append(svg(brand.paths, { fill: 'currentColor' }));
  } else {
    el.append([...name.trim()][0]?.toUpperCase() ?? '?');
  }
  return el;
}

// ---------- saved copy, for instant and offline starts ----------

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY));
  } catch {
    return null;
  }
}
function writeCache() {
  const write = (subs) => localStorage.setItem(CACHE_KEY, JSON.stringify({ user: state.user, subs }));
  try {
    write(state.subs);
  } catch { // out of room, so leave out the images
    write(state.subs.map((s) => ({ ...s, custom_icon: null })));
  }
}

// ---------- data ----------

let revision = 0; // bumped by every load and change, so a slow load can't undo a newer change

const isOffline = (error, status) => !navigator.onLine || status === 0 || error?.name === 'AuthRetryableFetchError';

async function load() {
  const mine = ++revision;
  const { data: { session }, error: authError } = await sb.auth.getSession();
  if (mine !== revision) return;
  if (!session) {
    if (authError && isOffline(authError) && state.user) return showNotice('Offline. Showing your last saved data.');
    return showSignIn();
  }
  if (state.user?.id !== session.user.id) state.subs = null;
  state.user = { id: session.user.id, email: session.user.email };
  if (!screen) showMain();

  const { data, error, status } = await table().select(COLUMNS).order('name');
  if (mine !== revision) return;
  if (error) {
    return showNotice(isOffline(error, status)
      ? (state.subs ? 'Offline. Showing your last saved data.' : 'You’re offline. Connect to load your subscriptions.')
      : `Couldn’t load your subscriptions: ${error.message}`);
  }
  state.subs = data;
  state.notice = '';
  writeCache();
  update();
}

function showNotice(text) {
  state.notice = text;
  if (screen) update();
}

/** Runs one insert, update or delete. Throws with a readable message if it fails. */
async function change(request, apply) {
  const { data, error, status } = await request;
  if (error) throw new Error(isOffline(error, status) ? 'You’re offline. Try again when you’re connected.' : error.message);
  revision++;
  state.subs = apply(state.subs ?? [], data);
  writeCache();
  update();
}

// ---------- main screen ----------

let screen = null; // the parts of the main screen that change

function showMain() {
  screen = {
    total: h('p', { class: 'total', 'aria-live': 'polite' }),
    caption: h('p', { class: 'caption' }),
    notice: h('p', { class: 'notice', role: 'status' }),
    title: h('button', { class: 'month', type: 'button', title: 'Back to this month', onclick: () => goTo(null) }),
    grid: h('div', { class: 'grid' }),
    listTitle: h('h2'),
    list: h('div', { class: 'list' }),
  };
  const sort = h('select', {
    'aria-label': 'Sort',
    onchange: (e) => {
      state.sort = e.target.value;
      localStorage.setItem(SORT_KEY, state.sort);
      update();
    },
  }, h('option', { value: 'date' }, 'By date'), h('option', { value: 'price' }, 'By price'), h('option', { value: 'name' }, 'By name'));
  sort.value = state.sort;

  const calendar = h('section', { class: 'calendar', 'aria-label': 'Payment calendar' },
    h('div', { class: 'rings', 'aria-hidden': 'true' }, Array.from({ length: 12 }, () => h('i'))),
    h('div', { class: 'calendar-head' },
      screen.title,
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Previous month', onclick: () => step(-1) }, icon('left', 20)),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Next month', onclick: () => step(1) }, icon('right', 20)),
    ),
    h('div', { class: 'grid weekdays', 'aria-hidden': 'true' },
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => h('span', {}, d))),
    screen.grid,
  );
  onSwipe(calendar, step);

  app.replaceChildren(
    h('header', { class: 'top' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Account', onclick: openAccount }, icon('user')),
      h('h1', {}, 'Subscriptions'),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Add subscription', onclick: () => openEditor() }, icon('plus', 24)),
    ),
    h('section', { class: 'summary' }, screen.total, screen.caption, screen.notice),
    calendar,
    h('section', { class: 'upcoming' },
      h('div', { class: 'list-head' }, screen.listTitle, h('label', { class: 'sort' }, sort, icon('down', 14))),
      screen.list,
    ),
  );
  update();
}

const viewedMonth = () => state.month ?? fromISO(localISO());

function goTo(month) {
  const now = fromISO(localISO());
  state.month = month && (month.y !== now.y || month.m !== now.m) ? month : null;
  update();
}
const step = (n) => goTo(addMonths(viewedMonth(), n));

function onSwipe(el, go) {
  let from = null;
  el.addEventListener('pointerdown', (e) => { from = e.pointerType === 'touch' ? e : null; });
  el.addEventListener('pointercancel', () => { from = null; });
  el.addEventListener('pointerup', (e) => {
    if (!from) return;
    const dx = e.clientX - from.clientX;
    const dy = e.clientY - from.clientY;
    from = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) go(dx < 0 ? 1 : -1);
  });
}

function update() {
  const today = localISO();
  const { y, m } = viewedMonth();
  const first = toISO(y, m, 1);
  const payments = monthPayments(state.subs ?? [], y, m);
  const isCurrent = !state.month;

  screen.total.textContent = state.subs ? money(sumCents(payments)) : '–';
  if (isCurrent) {
    const left = sumCents(payments.filter((p) => p.date >= today));
    screen.caption.textContent = `Total this month · ${money(left)} left to pay`;
  } else {
    screen.caption.textContent = `Total in ${monthName(first)}`;
  }
  screen.notice.textContent = state.notice;
  screen.notice.hidden = !state.notice;

  screen.title.replaceChildren(monthName(first), h('span', {}, ` ${y}`));
  drawGrid(y, m, payments, today);
  drawList(isCurrent, first, payments, today);
  dayPopover?.place(); // the calendar may have moved
}

function drawGrid(y, m, payments, today) {
  const lead = weekday(toISO(y, m, 1));
  const days = daysInMonth(y, m);
  const before = addMonths({ y, m }, -1);
  const lastDay = daysInMonth(before.y, before.m);
  const outside = (d) => h('span', { class: 'day outside', 'aria-hidden': 'true' }, d);

  const cells = [];
  for (let i = lead; i > 0; i--) cells.push(outside(lastDay - i + 1));
  for (let d = 1; d <= days; d++) {
    const date = toISO(y, m, d);
    const due = payments.filter((p) => p.date === date).map((p) => p.sub);
    const label = due.length
      ? `${longDate(date)}: ${due.map((s) => `${s.name} ${money(s.price_cents)}`).join(', ')}`
      : `${longDate(date)}: add a subscription`;
    cells.push(h('button', {
      class: `day${date === today ? ' today' : ''}${date === dayPopover?.date ? ' open' : ''}`,
      type: 'button',
      'data-date': date,
      'aria-label': label,
      'aria-current': date === today && 'date',
      onclick: () => openDay(date, due),
    },
    due.length
      ? h('span', { class: `stack${due.length > 1 ? ' many' : ''}` },
        due.slice(0, 2).reverse().map(tile),
        due.length > 2 && h('b', { class: 'count' }, due.length),
        h('span', { class: 'corner' }, d))
      : h('span', { class: 'number' }, d)));
  }
  for (let d = 1; cells.length % 7; d++) cells.push(outside(d));
  screen.grid.replaceChildren(...cells);
}

const SORTS = {
  date: (a, b) => a.date.localeCompare(b.date) || a.sub.name.localeCompare(b.sub.name),
  price: (a, b) => b.sub.price_cents - a.sub.price_cents || SORTS.date(a, b),
  name: (a, b) => a.sub.name.localeCompare(b.sub.name) || SORTS.date(a, b),
};

function drawList(isCurrent, first, payments, today) {
  screen.listTitle.textContent = isCurrent ? 'Upcoming' : monthName(first);
  if (!state.subs) return screen.list.replaceChildren();

  // This month lists each subscription's next payment. Other months list what falls in them.
  const rows = isCurrent
    ? state.subs.map((sub) => ({ sub, date: nextPayment(sub, today) })).filter((r) => r.date)
    : payments;

  if (rows.length) {
    screen.list.replaceChildren(...[...rows].sort(SORTS[state.sort] ?? SORTS.date).map((r) => row(r, today)));
  } else if (state.subs.length) {
    screen.list.replaceChildren(h('p', { class: 'empty' }, isCurrent ? 'No upcoming payments.' : 'No payments this month.'));
  } else {
    screen.list.replaceChildren(h('div', { class: 'empty' },
      h('p', {}, 'Add what you pay for and it shows up on the calendar.'),
      h('button', { class: 'btn', type: 'button', onclick: () => openEditor() }, 'Add subscription')));
  }
}

function row({ sub, date }, today) {
  const cycle = cycleKey(sub) === 'month-1' ? '' : ` · ${cycleLabel(sub)}`;
  return h('button', { class: 'row', type: 'button', onclick: () => openEditor(sub) },
    tile(sub),
    h('span', { class: 'row-text' }, h('strong', {}, sub.name), h('small', {}, friendlyDate(date, today) + cycle)),
    h('span', { class: 'price' }, money(sub.price_cents)));
}

// ---------- sheets ----------

function openSheet(label, ...content) {
  const dialog = h('dialog', { class: 'sheet', 'aria-label': label, tabindex: -1 }, content);
  dialog.addEventListener('click', (e) => { if (e.target === dialog) closeSheet(dialog); });
  dialog.addEventListener('close', () => dialog.remove()); // Escape or the phone's back button
  document.body.append(dialog);
  dialog.showModal();
  dialog.focus({ preventScroll: true }); // rather than the first button
  return dialog;
}

// The on-screen keyboard covers the page without resizing it, so keep sheets inside the part
// that's still visible, and the field being typed in within the sheet.
const viewport = window.visualViewport;
function fitSheets() {
  if (viewport.scale > 1.01) return; // zoomed in, not a keyboard
  const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
  const { style } = document.documentElement;
  style.setProperty('--visible', `${viewport.height}px`);
  style.setProperty('--keyboard', `${covered}px`);
}
viewport?.addEventListener('scroll', fitSheets);
viewport?.addEventListener('resize', () => {
  fitSheets();
  document.querySelector('dialog :is(input, select):focus')?.scrollIntoView({ block: 'nearest' });
});

// The 'close' event can arrive late, and a lingering sheet would share field ids with the next one.
function closeSheet(dialog) {
  dialog.close();
  dialog.remove();
}

// ---------- a day's payments ----------

let dayPopover = null; // { date, place } while one is open
const BUBBLE_PAD = 24; // spare room around the bubble for the spring to overshoot into

/** Shows what's due on a day in a bubble that grows out of its date. A day with nothing due starts a new one. */
function openDay(date, due) {
  if (!due.length) return openEditor(null, date);

  const card = h('div', { class: 'day-card' },
    h('div', { class: 'day-head' },
      h('h2', {}, monthDay(date)),
      h('strong', {}, money(due.reduce((n, s) => n + s.price_cents, 0)))),
    h('div', { class: 'day-list' }, due.map((sub) => h('button', {
      class: 'row',
      type: 'button',
      onclick: () => {
        if (closing) return;
        openEditor(sub);
        shut(false);
      },
    },
    tile(sub),
    h('span', { class: 'row-text' }, h('strong', {}, sub.name)),
    h('span', { class: 'price' }, money(sub.price_cents))))));
  const pin = h('button', { class: 'pin', type: 'button', 'aria-label': 'Close', onclick: () => shut() }, fromISO(date).d);
  const bubble = h('div', { class: 'bubble' }, card, pin);
  const dialog = h('dialog', { class: 'day-popover', 'aria-label': longDate(date), tabindex: -1 }, bubble);
  const cell = () => screen?.grid.querySelector(`[data-date="${date}"]`);

  let shape;
  let growing = null;
  let closing = false;

  function place() {
    const day = cell()?.getBoundingClientRect();
    if (!day) return dialog.close();
    const grid = screen.grid.getBoundingClientRect();
    const middle = day.left + day.width / 2;
    // The card's sides line up with the collar around a date in the first or last column.
    const inset = day.width / 2 - COLLAR;
    const width = grid.width - 2 * inset;

    card.style.width = `${width}px`;
    card.style.maxHeight = '';
    const above = day.top - 12;
    const below = window.innerHeight - day.bottom - 12;
    const flip = card.offsetHeight > above && below > above;
    card.style.maxHeight = `${Math.max(160, flip ? below : above)}px`;

    const height = card.offsetHeight;
    shape = { x: middle - grid.left - inset, y: height + day.height / 2, width, height, flip, pad: BUBBLE_PAD };
    const tail = day.height / 2 + COLLAR;
    const pinY = flip ? COLLAR : shape.y;
    bubble.style.padding = `${BUBBLE_PAD + (flip ? tail : 0)}px ${BUBBLE_PAD}px ${BUBBLE_PAD + (flip ? 0 : tail)}px`;
    bubble.style.clipPath = `path("${bubblePath(shape, 1)}")`;
    pin.style.left = `${shape.x + BUBBLE_PAD}px`;
    pin.style.top = `${pinY + BUBBLE_PAD}px`;
    card.style.transformOrigin = `${shape.x}px ${flip ? pinY - tail : pinY}px`;
    dialog.style.left = `${grid.left + inset - BUBBLE_PAD + window.scrollX}px`;
    dialog.style.top = `${(flip ? day.top + day.height / 2 - COLLAR : day.top - height) - BUBBLE_PAD + window.scrollY}px`;
  }

  function morph(duration, progress) {
    const timing = { duration, fill: 'forwards' };
    const small = (2 * COLLAR) / shape.width; // scaled with the outline, so its edges never cut into the text
    card.animate(keyframes(duration, progress, (g) => ({ transform: `scale(${small + (1 - small) * g})` })), timing);
    return bubble.animate(
      keyframes(duration, progress, (g) => ({ clipPath: `path("${bubblePath(shape, g)}")` })), timing);
  }

  /** Shrinks back into the date. Focus returns there too, unless something else has opened. */
  async function shut(refocus = true) {
    if (closing) return;
    closing = true;
    dialog.classList.add('closing');
    const timing = { duration: SHRINK_MS, fill: 'forwards' };
    const fade = dialog.animate({ opacity: [1, 1, 0], offset: [0, 0.6, 1] }, timing);
    if (!reducedMotion.matches) {
      card.animate({ opacity: 0 }, { duration: 80, fill: 'forwards' });
      morph(SHRINK_MS, shrink(growing ? spring(growing.currentTime ?? 0) : 1));
    }
    setTimeout(() => cell()?.classList.remove('open'), SHRINK_MS * 0.5);
    await fade.finished;
    if (refocus) {
      dialog.close();
      cell()?.focus({ preventScroll: true }); // the calendar may have been redrawn since
    }
    gone();
  }

  function gone() {
    dialog.remove();
    window.removeEventListener('resize', place);
    if (dayPopover?.place !== place) return;
    dayPopover = null;
    cell()?.classList.remove('open');
  }

  dialog.addEventListener('click', (e) => { if (e.target === dialog) shut(); });
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); shut(); }); // Escape or the phone's back button
  dialog.addEventListener('close', gone);
  window.addEventListener('resize', place);

  // showModal scrolls to what it focuses, and the dialog isn't in place yet, so hold the page still.
  const { scrollX, scrollY } = window;
  dialog.style.top = `${scrollY}px`;
  document.body.append(dialog);
  dialog.showModal();
  dialog.focus({ preventScroll: true });
  if (window.scrollY !== scrollY) window.scrollTo(scrollX, scrollY);
  dayPopover = { date, place };
  cell().classList.add('open');
  place();
  if (reducedMotion.matches) {
    dialog.animate({ opacity: [0, 1] }, 150);
  } else {
    pin.animate({ opacity: [0, 1] }, 70);
    card.animate({ opacity: [0, 0, 1], offset: [0, 0.2, 1] }, 200);
    growing = morph(GROW_MS, spring);
    // Let go once settled, so a later resize can reshape it.
    growing.finished.then(() => {
      if (closing) return;
      growing = null;
      for (const el of [bubble, card]) el.getAnimations().forEach((a) => a.cancel());
    });
  }
}

function openAccount() {
  const error = h('p', { class: 'error', role: 'alert' });
  const sheet = openSheet('Account',
    h('div', { class: 'sheet-head' },
      h('h2', {}, 'Account'),
      h('button', { class: 'text-btn strong', type: 'button', onclick: () => closeSheet(sheet) }, 'Done')),
    h('p', { class: 'account-email' }, 'Signed in as ', h('strong', {}, state.user.email)),
    h('button', {
      class: 'btn btn-quiet',
      type: 'button',
      onclick: async () => {
        // 'local' keeps the same account signed in on other devices and in other apps.
        const { error: failed } = await sb.auth.signOut({ scope: 'local' });
        if (failed) error.textContent = failed.message;
        else showSignIn();
      },
    }, 'Sign out'),
    error);
}

function openEditor(sub = null, date = localISO()) {
  const name = h('input', {
    id: 'f-name', required: true, maxlength: 80, autocomplete: 'off', placeholder: 'Netflix', value: sub?.name ?? '',
  });
  const price = h('input', {
    id: 'f-price', required: true, inputmode: 'decimal', autocomplete: 'off', placeholder: '0.00',
    value: sub ? (sub.price_cents / 100).toFixed(2) : '',
  });
  const options = sub && !CYCLE_OPTIONS.some(([k]) => k === cycleKey(sub))
    ? [...CYCLE_OPTIONS, [cycleKey(sub), cycleLabel(sub)]]
    : CYCLE_OPTIONS;
  const cycle = h('select', { id: 'f-cycle' }, options.map(([k, label]) => h('option', { value: k }, label)));
  cycle.value = sub ? cycleKey(sub) : 'month-1';
  const starts = h('input', { id: 'f-starts', type: 'date', required: true, value: sub?.starts_on ?? date });
  const ends = h('input', { id: 'f-ends', type: 'date', value: sub?.ends_on ?? '' });
  const error = h('p', { class: 'error', role: 'alert' });
  const save = h('button', { class: 'text-btn strong', type: 'submit' }, 'Save');

  let color = sub?.color ?? COLORS[0];
  let useLogo = sub ? Boolean(sub.icon) || !matchBrand(sub.name) : true;
  let image = sub?.custom_icon ?? null; // wins over the logo and the letter
  const chosenIcon = () => (useLogo && !image ? matchBrand(name.value)?.slug ?? null : null);

  const preview = h('div', { class: 'preview' });
  const logoToggle = h('button', {
    class: 'text-btn',
    type: 'button',
    onclick: () => { useLogo = Boolean(image) || !useLogo; image = null; draw(); },
  });
  const picker = h('input', { type: 'file', accept: 'image/*', hidden: true, 'aria-label': 'Icon image', onchange: pickImage });
  const imageButton = h('button', {
    class: 'text-btn',
    type: 'button',
    onclick: () => {
      if (!image) return picker.click();
      image = null;
      draw();
    },
  });
  const swatches = h('div', { class: 'swatches', role: 'group', 'aria-label': 'Color' }, COLORS.map((c) => {
    const el = h('button', { type: 'button', 'aria-label': c, 'data-color': c, onclick: () => { color = c; draw(); } });
    el.style.background = c;
    return el;
  }));
  const chips = h('div', { class: 'chips' });

  function draw() {
    const brand = matchBrand(name.value);
    preview.replaceChildren(tile({ name: name.value, icon: chosenIcon(), color, custom_icon: image }));
    logoToggle.hidden = !brand;
    logoToggle.textContent = chosenIcon() ? 'Use a letter instead' : 'Use the logo';
    const isLetter = !image && !chosenIcon() && Boolean(name.value.trim());
    swatches.hidden = !isLetter;
    imageButton.hidden = !image && !isLetter;
    imageButton.textContent = image ? 'Remove image' : 'Upload an icon';
    for (const el of swatches.children) el.setAttribute('aria-pressed', el.dataset.color === color);

    const offers = brand ? [] : suggestBrands(name.value);
    chips.hidden = !offers.length;
    chips.replaceChildren(...offers.map((b) => h('button', {
      class: 'chip', type: 'button',
      onclick: () => { name.value = b.name; useLogo = true; image = null; draw(); price.focus(); },
    }, tile({ name: b.name, icon: b.slug }), b.name)));
  }
  name.addEventListener('input', draw);

  async function pickImage() {
    const [file] = picker.files;
    if (!file) return;
    error.textContent = '';
    save.disabled = true;
    try {
      image = await iconFromFile(file);
      draw();
    } catch {
      fail('That image can’t be used. Try a PNG or JPEG.');
    } finally {
      picker.value = ''; // so the same file can be picked again
      save.disabled = false;
    }
  }

  async function submit(e) {
    e.preventDefault();
    error.textContent = '';
    const cents = parsePrice(price.value);
    if (!name.value.trim()) return fail('Enter a name.', name);
    if (cents == null) return fail('Enter a price like 12.99.', price);
    if (ends.value && ends.value < starts.value) return fail('The end date is before the payment date.', ends);

    const [unit, count] = cycle.value.split('-');
    const values = {
      name: name.value.trim(), price_cents: cents, interval_unit: unit, interval_count: Number(count),
      starts_on: starts.value, ends_on: ends.value || null, icon: chosenIcon(), color,
    };
    // Only when changed, so editing from a saved copy that lacks the image can't erase it.
    if (image !== (sub?.custom_icon ?? null)) values.custom_icon = image;
    await run(sub
      ? () => change(table().update(values).eq('id', sub.id).select(COLUMNS).single(),
        (subs, saved) => subs.map((s) => (s.id === saved.id ? saved : s)))
      : () => change(table().insert(values).select(COLUMNS).single(), (subs, saved) => [...subs, saved]));
  }

  function fail(text, field) {
    error.textContent = text;
    field?.focus();
  }

  async function run(action) {
    save.disabled = true;
    try {
      await action();
      closeSheet(sheet);
    } catch (err) {
      fail(err.message);
    } finally {
      save.disabled = false;
    }
  }

  function remove() {
    if (!confirm(`Delete ${sub.name}? It also disappears from past months. To keep them, set an end date instead.`)) return;
    run(() => change(table().delete().eq('id', sub.id), (subs) => subs.filter((s) => s.id !== sub.id)));
  }

  const field = (label, input, hint) => h('div', { class: 'field' },
    h('div', { class: 'field-line' }, h('label', { for: input.id }, label), input),
    hint && h('small', {}, hint));

  const sheet = openSheet(sub ? 'Edit subscription' : 'New subscription',
    h('form', { novalidate: true, onsubmit: submit },
      h('div', { class: 'sheet-head' },
        h('button', { class: 'text-btn', type: 'button', onclick: () => closeSheet(sheet) }, 'Cancel'),
        h('h2', {}, sub ? 'Edit' : 'New subscription'),
        save),
      h('div', { class: 'identity' }, preview, logoToggle, swatches, imageButton, picker),
      h('div', { class: 'fields' }, field('Name', name)),
      chips,
      h('div', { class: 'fields' },
        field('Price', price),
        field('Repeats', cycle),
        field('Payment date', starts, 'Repeats from this day. Pick an earlier payment to fill in past months.'),
        field('Ends', ends, 'Optional. Set this when you cancel.')),
      error,
      sub && h('button', { class: 'btn btn-danger', type: 'button', onclick: remove }, 'Delete')));
  draw();
}

// ---------- sign in and sign up ----------

function showSignIn() {
  revision++;
  Object.assign(state, { user: null, subs: null, month: null, notice: '' });
  screen = null;
  localStorage.removeItem(CACHE_KEY);
  document.querySelectorAll('dialog').forEach(closeSheet);
  drawSignIn();
}

/** The signed-out screen: signing in, or creating an account when `signUp` is true. */
function drawSignIn({ signUp = false, address = '', message = '' } = {}) {
  const email = h('input', { id: 'email', type: 'email', required: true, autocomplete: 'username', value: address });
  const password = h('input', {
    id: 'password', type: 'password', required: true, autocomplete: signUp ? 'new-password' : 'current-password',
  });
  const error = h('p', { class: 'error', role: 'alert' });
  const submit = h('button', { class: 'btn', type: 'submit' }, signUp ? 'Create account' : 'Sign in');

  app.replaceChildren(h('form', {
    class: 'sign-in',
    onsubmit: async (e) => {
      e.preventDefault();
      submit.disabled = true;
      error.textContent = '';
      const credentials = { email: email.value.trim(), password: password.value };
      const { data, error: failed } = signUp
        ? await sb.auth.signUp({ ...credentials, options: { emailRedirectTo: location.origin + location.pathname } })
        : await sb.auth.signInWithPassword(credentials);
      submit.disabled = false;
      if (failed) error.textContent = failed.message;
      else if (!signUp || data.session) load();
      // Supabase reports an address that's already registered as a user with no identities, and sends no email.
      else if (!data.user?.identities?.length) error.textContent = 'That email already has an account. Sign in instead.';
      else drawSignIn({ address: credentials.email, message: `Open the link we sent to ${credentials.email}, then sign in.` });
    },
  },
  h('img', { src: 'icons/icon-192.png', alt: '', width: 72, height: 72 }),
  h('h1', {}, 'Subscriptions'),
  message && h('p', { class: 'caption', role: 'status' }, message),
  h('div', { class: 'fields' },
    h('div', { class: 'field' }, h('div', { class: 'field-line' }, h('label', { for: 'email' }, 'Email'), email)),
    h('div', { class: 'field' }, h('div', { class: 'field-line' }, h('label', { for: 'password' }, 'Password'), password))),
  submit,
  h('button', {
    class: 'btn btn-quiet', type: 'button', onclick: () => drawSignIn({ signUp: !signUp, address: email.value }),
  }, signUp ? 'Back to sign in' : 'Sign up'),
  error));
}

// ---------- start ----------

const saved = readCache();
if (saved?.user && saved.subs) {
  state.user = saved.user;
  state.subs = saved.subs;
  showMain();
}
load();

sb.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT' && state.user) setTimeout(showSignIn);
});

// Coming back to the app: the day may have changed, and so may the data.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !state.user) return;
  if (screen) update();
  load();
});
window.addEventListener('online', () => { if (state.user) load(); });
