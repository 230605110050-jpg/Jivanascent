begin;

create table if not exists public.store_products (
  id bigint generated always as identity primary key,
  aroma_id bigint not null unique references public.aroma(id) on delete cascade,
  description text not null default '',
  image_url text,
  is_published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.store_variants (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.store_products(id) on delete cascade,
  size_ml numeric not null check (size_ml > 0),
  price numeric not null check (price >= 0),
  price_override boolean not null default false,
  is_active boolean not null default true,
  unique (product_id, size_ml)
);

create table if not exists public.store_bottle_options (
  id bigint generated always as identity primary key,
  bottle_id bigint not null unique references public.botol(id) on delete cascade,
  is_active boolean not null default true
);

create table if not exists public.store_orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique,
  tracking_token_hash text not null unique,
  buyer_name text not null,
  buyer_phone text not null,
  shipping_method text not null check (shipping_method in ('pickup', 'local', 'expedition')),
  shipping_address text,
  shipping_note text,
  shipping_fee numeric not null default 0 check (shipping_fee >= 0),
  payment_method text not null check (payment_method in ('transfer', 'cod', 'pickup')),
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'awaiting_verification', 'paid', 'refunded')),
  order_status text not null default 'pending_confirmation'
    check (order_status in ('pending_confirmation', 'confirmed', 'processing', 'ready_for_pickup', 'shipped', 'completed', 'cancelled')),
  fulfillment_status text not null default 'not_started'
    check (fulfillment_status in ('not_started', 'ready_for_pickup', 'shipped', 'delivered')),
  subtotal numeric not null check (subtotal >= 0),
  total numeric not null check (total >= 0),
  customer_note text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.store_order_items (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.store_orders(id) on delete cascade,
  product_id bigint references public.store_products(id) on delete set null,
  variant_id bigint references public.store_variants(id) on delete set null,
  aroma_name text not null,
  size_ml numeric not null check (size_ml > 0),
  bottle_id bigint references public.botol(id) on delete set null,
  bottle_name text not null,
  quantity integer not null check (quantity between 1 and 10),
  unit_price numeric not null check (unit_price >= 0),
  bottle_unit_price numeric not null check (bottle_unit_price >= 0),
  line_total numeric not null check (line_total >= 0),
  transaction_draft jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.store_stock_reservations (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.store_orders(id) on delete cascade,
  transaction_draft jsonb not null,
  state text not null default 'active' check (state in ('active', 'committed', 'released')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (order_id, id)
);

create table if not exists public.store_stock_movements (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.store_orders(id) on delete cascade,
  movement_type text not null check (movement_type in ('reserved', 'committed', 'released')),
  transaction_draft jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.store_stock_revision (
  id integer primary key check (id = 1),
  revision bigint not null default 0
);

insert into public.store_stock_revision (id, revision)
values (1, 0)
on conflict (id) do nothing;

create table if not exists public.store_push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.store_notification_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.store_orders(id) on delete cascade,
  status text not null check (status in ('sent', 'partial', 'failed', 'not_configured')),
  delivered_count integer not null default 0,
  failure_count integer not null default 0,
  error_summary text,
  created_at timestamptz not null default now()
);

create table if not exists public.store_checkout_rate_limits (
  client_hash text primary key,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0
);

create index if not exists store_products_published_order_idx
  on public.store_products (is_published, sort_order);
create index if not exists store_variants_active_idx
  on public.store_variants (product_id, is_active, size_ml);
create index if not exists store_orders_status_created_idx
  on public.store_orders (order_status, created_at desc);
create index if not exists store_order_items_order_idx
  on public.store_order_items (order_id);
create index if not exists store_stock_reservations_live_idx
  on public.store_stock_reservations (state, expires_at);
create index if not exists store_push_subscriptions_user_idx
  on public.store_push_subscriptions (user_id);

create or replace function public.store_bump_stock_revision()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.store_stock_revision
  set revision = revision + 1
  where id = 1;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create or replace function public.store_seed_product_variants(p_product_id bigint)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_packages jsonb;
  v_package jsonb;
begin
  select data -> 'paket' into v_packages
  from public.settings
  where id = 1;

  if jsonb_typeof(v_packages) <> 'array' then
    return;
  end if;

  for v_package in select value from jsonb_array_elements(v_packages)
  loop
    insert into public.store_variants (product_id, size_ml, price)
    values (
      p_product_id,
      (v_package ->> 'ml')::numeric,
      greatest(0, coalesce((v_package ->> 'harga')::numeric, 0))
    )
    on conflict (product_id, size_ml) do nothing;
  end loop;
end;
$$;

create or replace function public.store_seed_product_for_aroma()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_product_id bigint;
begin
  insert into public.store_products (aroma_id)
  values (new.id)
  on conflict (aroma_id) do update set aroma_id = excluded.aroma_id
  returning id into v_product_id;

  perform public.store_seed_product_variants(v_product_id);
  return new;
end;
$$;

create or replace function public.store_seed_variants_for_product()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.store_seed_product_variants(new.id);
  return new;
end;
$$;

create or replace function public.store_sync_variants_from_settings()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_packages jsonb;
  v_package jsonb;
begin
  v_packages := new.data -> 'paket';
  if jsonb_typeof(v_packages) <> 'array' then
    return new;
  end if;

  update public.store_variants
  set is_active = false
  where price_override = false;

  for v_package in select value from jsonb_array_elements(v_packages)
  loop
    insert into public.store_variants (product_id, size_ml, price)
    select p.id,
           (v_package ->> 'ml')::numeric,
           greatest(0, coalesce((v_package ->> 'harga')::numeric, 0))
    from public.store_products p
    on conflict (product_id, size_ml) do update
      set price = excluded.price,
          is_active = true
      where public.store_variants.price_override = false;
  end loop;

  return new;
end;
$$;

create or replace function public.store_sync_reservation_status()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.order_status = 'cancelled' then
    update public.store_stock_reservations
    set state = 'released'
    where order_id = new.id and state <> 'released';
  elsif new.order_status in ('confirmed', 'processing', 'ready_for_pickup', 'shipped', 'completed') then
    update public.store_stock_reservations
    set state = 'committed',
        expires_at = greatest(expires_at, now())
    where order_id = new.id and state = 'active';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.store_log_reservation_movement()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.store_stock_movements (order_id, movement_type, transaction_draft)
    values (new.order_id, 'reserved', new.transaction_draft);
  elsif new.state is distinct from old.state then
    if new.state = 'committed' then
      insert into public.store_stock_movements (order_id, movement_type, transaction_draft)
      values (new.order_id, 'committed', new.transaction_draft);
    elsif new.state = 'released' then
      insert into public.store_stock_movements (order_id, movement_type, transaction_draft)
      values (new.order_id, 'released', new.transaction_draft);
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create or replace function public.get_public_store_catalog()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_products jsonb;
  v_bottles jsonb;
  v_bottle_included boolean;
begin
  select coalesce((data ->> 'paketBotol') = 'Ya', false)
  into v_bottle_included
  from public.settings
  where id = 1;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'aromaId', a.id,
        'name', a.nama,
        'description', p.description,
        'imageUrl', p.image_url,
        'variants', coalesce((
          select jsonb_agg(
            jsonb_build_object('id', v.id, 'sizeMl', v.size_ml, 'price', v.price)
            order by v.size_ml
          )
          from public.store_variants v
          where v.product_id = p.id and v.is_active = true
        ), '[]'::jsonb)
      )
      order by p.sort_order, a.nama
    ),
    '[]'::jsonb
  )
  into v_products
  from public.store_products p
  join public.aroma a on a.id = p.aroma_id
  where p.is_published = true;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', b.id,
        'name', b.nama,
        'sizeMl', b.ukuran,
        'price', coalesce(b.harga_jual, 0)
      )
      order by b.ukuran, b.nama
    ),
    '[]'::jsonb
  )
  into v_bottles
  from public.store_bottle_options o
  join public.botol b on b.id = o.bottle_id
  where o.is_active = true
    and b.nama <> 'Bawa Sendiri'
    and b.nama <> coalesce((
      select data -> 'ref' ->> 'tester'
      from public.settings
      where id = 1
    ), '');

  return jsonb_build_object(
    'products', v_products,
    'bottles', v_bottles,
    'bottleIncluded', coalesce(v_bottle_included, false)
  );
end;
$$;

create or replace function public.consume_store_checkout_limit(p_client_hash text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  if p_client_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'INVALID_CLIENT_HASH';
  end if;

  insert into public.store_checkout_rate_limits as current_limit (client_hash, window_started_at, request_count)
  values (p_client_hash, now(), 1)
  on conflict (client_hash) do update
  set window_started_at = case
        when current_limit.window_started_at <= now() - interval '10 minutes' then now()
        else current_limit.window_started_at
      end,
      request_count = case
        when current_limit.window_started_at <= now() - interval '10 minutes' then 1
        else current_limit.request_count + 1
      end
  returning request_count into v_count;

  delete from public.store_checkout_rate_limits
  where window_started_at <= now() - interval '1 day'
    and client_hash <> p_client_hash;

  return v_count <= 8;
end;
$$;

drop function if exists public.create_store_order_atomic(bigint, text, jsonb);
drop function if exists public.create_store_order_atomic(bigint, jsonb);
create or replace function public.create_store_order_atomic(
  p_expected_revision bigint,
  p_order jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_revision bigint;
  v_order_id uuid;
  v_item jsonb;
  v_expires_at timestamptz;
begin
  if coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    ''
  ) <> 'service_role' then
    raise exception using errcode = '42501', message = 'SERVICE_ROLE_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(734921084112::bigint);
  select revision into v_revision
  from public.store_stock_revision
  where id = 1
  for update;

  if v_revision is distinct from p_expected_revision then
    raise exception using errcode = '40001', message = 'STOCK_VERSION_CHANGED';
  end if;

  v_order_id := (p_order ->> 'id')::uuid;
  v_expires_at := (p_order ->> 'expires_at')::timestamptz;

  insert into public.store_orders (
    id, order_code, tracking_token_hash, buyer_name, buyer_phone,
    shipping_method, shipping_address, shipping_note, shipping_fee,
    payment_method, payment_status, order_status, fulfillment_status,
    subtotal, total, customer_note, expires_at
  ) values (
    v_order_id, p_order ->> 'order_code', p_order ->> 'tracking_token_hash',
    p_order ->> 'buyer_name', p_order ->> 'buyer_phone',
    p_order ->> 'shipping_method', nullif(p_order ->> 'shipping_address', ''),
    nullif(p_order ->> 'shipping_note', ''),
    coalesce((p_order ->> 'shipping_fee')::numeric, 0),
    p_order ->> 'payment_method', 'unpaid', 'pending_confirmation',
    'not_started', (p_order ->> 'subtotal')::numeric,
    (p_order ->> 'total')::numeric, nullif(p_order ->> 'customer_note', ''),
    v_expires_at
  );

  for v_item in select value from jsonb_array_elements(p_order -> 'items')
  loop
    insert into public.store_order_items (
      order_id, product_id, variant_id, aroma_name, size_ml,
      bottle_id, bottle_name, quantity, unit_price, bottle_unit_price,
      line_total, transaction_draft
    ) values (
      v_order_id, (v_item ->> 'product_id')::bigint,
      (v_item ->> 'variant_id')::bigint, v_item ->> 'aroma_name',
      (v_item ->> 'size_ml')::numeric, (v_item ->> 'bottle_id')::bigint,
      v_item ->> 'bottle_name', (v_item ->> 'quantity')::integer,
      (v_item ->> 'unit_price')::numeric,
      (v_item ->> 'bottle_unit_price')::numeric,
      (v_item ->> 'line_total')::numeric, v_item -> 'transaction_draft'
    );

    insert into public.store_stock_reservations (
      order_id, transaction_draft, state, expires_at
    ) values (
      v_order_id, v_item -> 'transaction_draft', 'active', v_expires_at
    );
  end loop;

  return jsonb_build_object('id', v_order_id, 'order_code', p_order ->> 'order_code');
end;
$$;

drop trigger if exists store_aroma_seed_product on public.aroma;
create trigger store_aroma_seed_product
after insert on public.aroma
for each row execute function public.store_seed_product_for_aroma();

drop trigger if exists store_product_seed_variants on public.store_products;
create trigger store_product_seed_variants
after insert on public.store_products
for each row execute function public.store_seed_variants_for_product();

drop trigger if exists store_settings_sync_variants on public.settings;
create trigger store_settings_sync_variants
after insert or update of data on public.settings
for each row execute function public.store_sync_variants_from_settings();

drop trigger if exists store_order_reservation_status on public.store_orders;
create trigger store_order_reservation_status
before update of order_status on public.store_orders
for each row when (old.order_status is distinct from new.order_status)
execute function public.store_sync_reservation_status();

drop trigger if exists store_reservation_log_movement on public.store_stock_reservations;
create trigger store_reservation_log_movement
after insert or update of state on public.store_stock_reservations
for each row execute function public.store_log_reservation_movement();

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'aroma', 'pembelian', 'transaksi', 'pemakaian',
    'bahan', 'botol', 'settings', 'store_products', 'store_variants',
    'store_bottle_options', 'store_stock_reservations'
  ]
  loop
    execute format('drop trigger if exists store_revision_%I on public.%I', v_table, v_table);
    execute format(
      'create trigger store_revision_%I after insert or update or delete on public.%I for each row execute function public.store_bump_stock_revision()',
      v_table, v_table
    );
  end loop;
end;
$$;

insert into public.store_products (aroma_id)
select a.id
from public.aroma a
on conflict (aroma_id) do nothing;

insert into public.store_bottle_options (bottle_id)
select b.id
from public.botol b
where b.nama <> 'Bawa Sendiri'
  and b.nama <> coalesce((
    select data -> 'ref' ->> 'tester'
    from public.settings
    where id = 1
  ), '')
on conflict (bottle_id) do nothing;

do $$
declare
  v_product record;
begin
  for v_product in select id from public.store_products
  loop
    perform public.store_seed_product_variants(v_product.id);
  end loop;
end;
$$;

alter table public.store_products enable row level security;
alter table public.store_variants enable row level security;
alter table public.store_bottle_options enable row level security;
alter table public.store_orders enable row level security;
alter table public.store_order_items enable row level security;
alter table public.store_stock_reservations enable row level security;
alter table public.store_stock_movements enable row level security;
alter table public.store_push_subscriptions enable row level security;
alter table public.store_notification_events enable row level security;
alter table public.store_stock_revision enable row level security;
alter table public.store_checkout_rate_limits enable row level security;

drop policy if exists store_products_public_read on public.store_products;
create policy store_products_public_read
on public.store_products for select to anon, authenticated
using (is_published = true);
drop policy if exists store_products_seller_manage on public.store_products;
create policy store_products_seller_manage
on public.store_products for all to authenticated
using (true) with check (true);

drop policy if exists store_variants_public_read on public.store_variants;
create policy store_variants_public_read
on public.store_variants for select to anon, authenticated
using (
  is_active = true and exists (
    select 1 from public.store_products p
    where p.id = product_id and p.is_published = true
  )
);
drop policy if exists store_variants_seller_manage on public.store_variants;
create policy store_variants_seller_manage
on public.store_variants for all to authenticated
using (true) with check (true);

drop policy if exists store_bottle_options_public_read on public.store_bottle_options;
create policy store_bottle_options_public_read
on public.store_bottle_options for select to anon, authenticated
using (is_active = true);
drop policy if exists store_bottle_options_seller_manage on public.store_bottle_options;
create policy store_bottle_options_seller_manage
on public.store_bottle_options for all to authenticated
using (true) with check (true);

drop policy if exists store_orders_seller_read on public.store_orders;
create policy store_orders_seller_read
on public.store_orders for select to authenticated using (true);
drop policy if exists store_orders_seller_update on public.store_orders;

drop policy if exists store_order_items_seller_read on public.store_order_items;
create policy store_order_items_seller_read
on public.store_order_items for select to authenticated using (true);
drop policy if exists store_reservations_seller_read on public.store_stock_reservations;
create policy store_reservations_seller_read
on public.store_stock_reservations for select to authenticated using (true);
drop policy if exists store_movements_seller_read on public.store_stock_movements;
create policy store_movements_seller_read
on public.store_stock_movements for select to authenticated using (true);

drop policy if exists store_push_subscriptions_own on public.store_push_subscriptions;
create policy store_push_subscriptions_own
on public.store_push_subscriptions for all to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists store_notifications_seller_read on public.store_notification_events;
create policy store_notifications_seller_read
on public.store_notification_events for select to authenticated using (true);

grant select on public.store_products, public.store_variants, public.store_bottle_options to anon, authenticated;
grant insert, update, delete on public.store_products, public.store_variants, public.store_bottle_options to authenticated;
grant select on public.store_orders to authenticated;
grant select on public.store_order_items, public.store_stock_reservations,
  public.store_stock_movements, public.store_notification_events to authenticated;
grant select, insert, update, delete on public.store_push_subscriptions to authenticated;
grant all on public.store_products, public.store_variants, public.store_bottle_options,
  public.store_orders, public.store_order_items, public.store_stock_reservations,
  public.store_stock_movements, public.store_notification_events to service_role;
grant all on public.store_checkout_rate_limits to service_role;
grant select, update on public.store_stock_revision to service_role;
grant usage, select on sequence public.store_products_id_seq,
  public.store_variants_id_seq, public.store_bottle_options_id_seq,
  public.store_order_items_id_seq, public.store_stock_reservations_id_seq,
  public.store_stock_movements_id_seq, public.store_push_subscriptions_id_seq,
  public.store_notification_events_id_seq to authenticated, service_role;

revoke all on function public.store_bump_stock_revision() from public, anon, authenticated;
revoke all on function public.store_seed_product_variants(bigint) from public, anon, authenticated;
revoke all on function public.store_seed_product_for_aroma() from public, anon, authenticated;
revoke all on function public.store_seed_variants_for_product() from public, anon, authenticated;
revoke all on function public.store_sync_variants_from_settings() from public, anon, authenticated;
revoke all on function public.store_sync_reservation_status() from public, anon, authenticated;
revoke all on function public.store_log_reservation_movement() from public, anon, authenticated;
revoke all on function public.get_public_store_catalog() from public, anon, authenticated;
grant execute on function public.get_public_store_catalog() to anon, authenticated;
grant execute on function public.get_public_store_catalog() to service_role;
revoke all on function public.consume_store_checkout_limit(text) from public, anon, authenticated;
grant execute on function public.consume_store_checkout_limit(text) to service_role;
revoke all on function public.create_store_order_atomic(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.create_store_order_atomic(bigint, jsonb) to service_role;

notify pgrst, 'reload schema';
commit;
