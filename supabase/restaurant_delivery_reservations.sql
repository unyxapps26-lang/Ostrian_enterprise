-- Delivery, reservas e cardápio digital (QR Code) do restaurante.
-- - table_orders.service_type ganha 'delivery' (endereço, taxa de entrega e saída para entrega);
-- - open_delivery_order: abre o pedido de entrega já com a taxa como item da conta;
-- - set_delivery_dispatched: marca que o pedido saiu (ou voltou) para entrega;
-- - restaurant_reservations + save_reservation / set_reservation_status;
-- - public_menu: cardápio público (sem login) para o QR Code da mesa.
-- Rodar depois de restaurant_menu_and_bills.sql. Idempotente.

-- ---------------------------------------------------------------- delivery
alter table public.table_orders add column if not exists delivery_address text;
alter table public.table_orders add column if not exists delivery_fee numeric(12,2);
alter table public.table_orders add column if not exists dispatched_at timestamptz;

do $$
begin
  alter table public.table_orders drop constraint if exists table_orders_service_type_check;
  alter table public.table_orders add constraint table_orders_service_type_check
    check (service_type in ('table', 'counter', 'pickup', 'delivery'));
  if not exists (select 1 from pg_constraint where conname = 'table_orders_delivery_address_check') then
    alter table public.table_orders add constraint table_orders_delivery_address_check
      check (delivery_address is null or length(delivery_address) <= 300);
  end if;
end;
$$;

create or replace function public.open_delivery_order(
  p_branch uuid, p_customer_name text, p_customer_phone text, p_address text,
  p_fee numeric default 0, p_eta timestamptz default null
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare a record; v_code integer; v_id uuid; v_fee numeric := round(coalesce(p_fee, 0), 2);
begin
  select * into a from public.restaurant_actor(p_branch, 'pos_tables');
  if nullif(btrim(p_customer_name), '') is null then raise exception 'Informe o nome do cliente.'; end if;
  if nullif(btrim(p_customer_phone), '') is null then raise exception 'Informe o telefone do cliente.'; end if;
  if length(btrim(coalesce(p_address, ''))) < 5 then raise exception 'Informe o endereço de entrega.'; end if;
  if v_fee < 0 or v_fee > 500 then raise exception 'Taxa de entrega inválida.'; end if;

  perform pg_advisory_xact_lock(hashtext('table_orders:' || p_branch::text));
  select coalesce(max(code), 0) + 1 into v_code from table_orders
   where branch_id = p_branch and opened_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';

  insert into table_orders (organization_id, branch_id, table_id, service_type, code, label, guests, customer_name,
                            customer_phone, pickup_at, delivery_address, delivery_fee, opened_by, opened_by_name)
  values (a.org_id, p_branch, null, 'delivery', v_code, 'Delivery', 1, left(btrim(p_customer_name), 60),
          left(btrim(p_customer_phone), 30), coalesce(p_eta, now() + interval '45 minutes'),
          left(btrim(p_address), 300), v_fee, a.profile_id, a.profile_name)
  returning id into v_id;

  -- A taxa entra como item da conta (sem produto), igual à taxa de serviço no fechamento.
  if v_fee > 0 then
    insert into table_order_items (organization_id, branch_id, order_id, product_id, product_name, quantity, unit_price,
                                   station, status, added_by, added_by_name, ready_at, delivered_at)
    values (a.org_id, p_branch, v_id, null, 'Taxa de entrega', 1, v_fee, 'none', 'delivered',
            a.profile_id, a.profile_name, now(), now());
  end if;
  return v_id;
end;
$$;

create or replace function public.set_delivery_dispatched(p_order uuid, p_dispatched boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare o record;
begin
  select * into o from public.table_order_for_update(p_order, 'pos_tables');
  if o.status not in ('open', 'bill_requested') then raise exception 'Este pedido já foi encerrado.'; end if;
  if not exists (select 1 from table_orders where id = p_order and service_type = 'delivery') then
    raise exception 'Só pedidos de delivery saem para entrega.';
  end if;
  update table_orders set dispatched_at = case when p_dispatched then now() end, updated_at = now() where id = p_order;
end;
$$;

-- ---------------------------------------------------------------- reservas
create table if not exists public.restaurant_reservations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  table_id uuid references public.restaurant_tables(id) on delete set null,
  customer_name text not null check (length(btrim(customer_name)) between 1 and 60),
  customer_phone text check (customer_phone is null or length(customer_phone) <= 30),
  party_size integer not null default 2 check (party_size between 1 and 99),
  reserved_for timestamptz not null,
  notes text check (notes is null or length(notes) <= 200),
  status text not null default 'booked' check (status in ('booked', 'seated', 'no_show', 'cancelled')),
  order_id uuid references public.table_orders(id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists restaurant_reservations_branch_day_idx
  on public.restaurant_reservations(branch_id, reserved_for);

alter table public.restaurant_reservations enable row level security;
drop policy if exists restaurant_reservations_read on public.restaurant_reservations;
create policy restaurant_reservations_read on public.restaurant_reservations for select to authenticated
using (organization_id = public.current_organization_id()
       and public.can_read_branch(branch_id)
       and (public.has_permission('pos_sell') or public.has_permission('pos_tables')));

create or replace function public.save_reservation(
  p_id uuid, p_branch uuid, p_customer_name text, p_customer_phone text, p_party_size integer,
  p_reserved_for timestamptz, p_table uuid default null, p_notes text default null
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare a record; v_id uuid;
begin
  select * into a from public.restaurant_actor(p_branch, 'pos_tables');
  if nullif(btrim(p_customer_name), '') is null then raise exception 'Informe o nome da reserva.'; end if;
  if p_reserved_for is null then raise exception 'Informe o dia e o horário.'; end if;
  if p_table is not null and not exists (select 1 from restaurant_tables where id = p_table and branch_id = p_branch and active) then
    raise exception 'Mesa não encontrada nesta filial.';
  end if;
  if p_id is null then
    insert into restaurant_reservations (organization_id, branch_id, table_id, customer_name, customer_phone, party_size,
                                         reserved_for, notes, created_by_name)
    values (a.org_id, p_branch, p_table, left(btrim(p_customer_name), 60), left(nullif(btrim(p_customer_phone), ''), 30),
            greatest(1, least(coalesce(p_party_size, 2), 99)), p_reserved_for, left(nullif(btrim(p_notes), ''), 200), a.profile_name)
    returning id into v_id;
  else
    update restaurant_reservations set
      table_id = p_table, customer_name = left(btrim(p_customer_name), 60),
      customer_phone = left(nullif(btrim(p_customer_phone), ''), 30),
      party_size = greatest(1, least(coalesce(p_party_size, 2), 99)), reserved_for = p_reserved_for,
      notes = left(nullif(btrim(p_notes), ''), 200), updated_at = now()
     where id = p_id and organization_id = a.org_id and branch_id = p_branch
    returning id into v_id;
    if v_id is null then raise exception 'Reserva não encontrada.'; end if;
  end if;
  return v_id;
end;
$$;

-- booked -> seated (com a comanda aberta) / no_show / cancelled; e de volta para booked.
create or replace function public.set_reservation_status(p_id uuid, p_status text, p_order uuid default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare r record; a record;
begin
  if p_status not in ('booked', 'seated', 'no_show', 'cancelled') then raise exception 'Situação inválida.'; end if;
  select id, branch_id into r from restaurant_reservations
   where id = p_id and organization_id = public.current_organization_id();
  if r.id is null then raise exception 'Reserva não encontrada.'; end if;
  select * into a from public.restaurant_actor(r.branch_id, 'pos_tables');
  update restaurant_reservations set status = p_status,
         order_id = case when p_status = 'seated' then coalesce(p_order, order_id) else order_id end,
         updated_at = now()
   where id = p_id;
end;
$$;

-- ---------------------------------------------------------------- cardápio digital (público)
-- Só o que o cliente pode ver: itens ativos do cardápio, com preço, seção, foto e opções.
create or replace function public.public_menu(p_org uuid, p_branch uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_org record; v_branch text; v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select id, coalesce(nullif(btrim(trade_name), ''), name) as name, segment into v_org
    from organizations where id = p_org;
  if v_org.id is null or v_org.segment <> 'restaurant' then return null; end if;
  if p_branch is not null then
    select name into v_branch from branches where id = p_branch and organization_id = p_org and active;
  end if;
  return jsonb_build_object(
    'store', v_org.name,
    'branch', v_branch,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'description', p.description, 'price', p.price,
               'section', coalesce(c.name, nullif(btrim(p.category), ''), 'Outros'),
               'section_sort', coalesce(c.sort_order, 0), 'sort', p.menu_sort,
               'image_url', p.image_url, 'sold_out', p.sold_out_on = v_today,
               'options', coalesce(p.option_groups, '[]'::jsonb))
             order by coalesce(c.sort_order, 0), coalesce(c.name, p.category), p.menu_sort, p.name)
        from products p
        left join product_categories c on c.id = p.category_id
       where p.organization_id = p_org and p.active and p.menu_item is not false and p.price > 0
         and (p.branch_id is null or p_branch is null or p.branch_id = p_branch)
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.open_delivery_order(uuid, text, text, text, numeric, timestamptz) from public, anon;
grant execute on function public.open_delivery_order(uuid, text, text, text, numeric, timestamptz) to authenticated;
revoke all on function public.set_delivery_dispatched(uuid, boolean) from public, anon;
grant execute on function public.set_delivery_dispatched(uuid, boolean) to authenticated;
revoke all on function public.save_reservation(uuid, uuid, text, text, integer, timestamptz, uuid, text) from public, anon;
grant execute on function public.save_reservation(uuid, uuid, text, text, integer, timestamptz, uuid, text) to authenticated;
revoke all on function public.set_reservation_status(uuid, text, uuid) from public, anon;
grant execute on function public.set_reservation_status(uuid, text, uuid) to authenticated;
revoke all on function public.public_menu(uuid, uuid) from public;
grant execute on function public.public_menu(uuid, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
