// Stands in for js/vendor/supabase.js, fixes the clock, and fakes the on-screen keyboard.
{
  const viewport = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 });
  Object.defineProperty(window, 'visualViewport', { value: viewport });
  window.setKeyboard = (height) => {
    viewport.height = innerHeight - height;
    viewport.dispatchEvent(new Event('resize'));
  };

  const RealDate = Date;
  const NOW = new RealDate(2026, 11, 17, 9, 41).getTime();
  window.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [NOW])); }
    static now() { return NOW; }
  };

  const params = new URLSearchParams(location.search);
  localStorage.removeItem('subscriptions:data');
  localStorage.removeItem('subscriptions:sort');

  const user = { id: 'u1', email: 'test@example.com' };
  const mock = window.mock = { session: params.has('signedout') ? null : { user }, offline: params.has('offline'), nextId: 1, rows: [], signOutScope: null };
  const add = (name, price_cents, starts_on, icon, rest = {}) => mock.rows.push({
    id: String(mock.nextId++), name, price_cents, interval_unit: 'month', interval_count: 1, starts_on, ends_on: null, icon, color: '#3a3a3c', ...rest,
  });
  if (!params.has('empty')) {
    add('Notion', 1000, '2026-03-02', 'notion');
    add('Google One', 199, '2025-06-06', 'google');
    add('Spotify', 1299, '2024-01-18', 'spotify');
    add('Figma', 1600, '2026-02-21', 'figma');
    add('Dropbox', 1199, '2026-05-24', 'dropbox');
    add('Netflix', 1799, '2023-08-28', 'netflix');
  }

  const reply = (data) => (mock.offline
    ? { data: null, error: { message: 'TypeError: Failed to fetch' }, status: 0 }
    : { data: structuredClone(data), error: null, status: 200 });

  function query() {
    let run = () => mock.rows;
    let match = () => true;
    let single = false;
    const q = {
      select: () => q,
      order: () => q,
      eq: (key, value) => { match = (r) => r[key] === value; return q; },
      single: () => { single = true; return q; },
      insert: (values) => { run = () => { const r = { id: String(mock.nextId++), ...values }; mock.rows.push(r); return [r]; }; return q; },
      update: (values) => { run = () => mock.rows.filter(match).map((r) => Object.assign(r, values)); return q; },
      delete: () => { run = () => { mock.rows = mock.rows.filter((r) => !match(r)); return null; }; return q; },
      then: (ok, no) => Promise.resolve().then(() => {
        if (mock.offline) return reply();
        const out = run();
        return reply(single ? out[0] : out);
      }).then(ok, no),
    };
    return q;
  }

  window.supabase = {
    createClient: () => ({
      schema: (name) => { mock.schema = name; return { from: query }; },
      auth: {
        getSession: async () => ({ data: { session: mock.session }, error: null }),
        signInWithPassword: async ({ password }) => {
          if (password !== 'right') return { error: { message: 'Invalid login credentials' } };
          mock.session = { user };
          return { error: null };
        },
        signUp: async ({ email, options }) => {
          mock.signUpRedirect = options.emailRedirectTo;
          return { data: { user: { email, identities: email === user.email ? [] : [{}] }, session: null }, error: null };
        },
        signOut: async ({ scope }) => { mock.signOutScope = scope; mock.session = null; return { error: null }; },
        onAuthStateChange: () => {},
      },
    }),
  };
}
