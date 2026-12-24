-- Subscriptions app. Lives in its own schema because this Supabase project is
-- shared with other apps (flash cards use `public`).

create schema subscriptions;
grant usage on schema subscriptions to authenticated;

create table subscriptions.subscriptions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name           text not null check (char_length(btrim(name)) between 1 and 80),
  price_cents    integer not null check (price_cents between 0 and 100000000),
  -- Billed every `interval_count` `interval_unit`s, counted from `starts_on`.
  interval_unit  text not null default 'month' check (interval_unit in ('week', 'month', 'year')),
  interval_count smallint not null default 1 check (interval_count between 1 and 52),
  starts_on      date not null,
  -- Last day a payment can fall on. Null means it keeps renewing.
  ends_on        date check (ends_on >= starts_on),
  -- Logo slug from js/brands.js, or null for a letter tile in `color`.
  icon           text check (char_length(icon) <= 40),
  color          text check (color ~ '^#[0-9a-f]{6}$'),
  created_at     timestamptz not null default now()
);

create index subscriptions_user_id_idx on subscriptions.subscriptions (user_id);

alter table subscriptions.subscriptions enable row level security;
grant select, insert, update, delete on subscriptions.subscriptions to authenticated;

create policy subscriptions_select_own on subscriptions.subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy subscriptions_insert_own on subscriptions.subscriptions
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy subscriptions_update_own on subscriptions.subscriptions
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy subscriptions_delete_own on subscriptions.subscriptions
  for delete to authenticated using ((select auth.uid()) = user_id);
