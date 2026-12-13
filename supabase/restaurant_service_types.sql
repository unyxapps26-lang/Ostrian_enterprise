-- Comandas de balcão e retirada (além das mesas).
-- table_orders.service_type: 'table' (mesa), 'counter' (balcão, com senha = code do dia) ou 'pickup'
-- (retirada: cliente busca no horário combinado). Comandas avulsas antigas viram balcão.
-- Rodar depois de restaurant_tables.sql. Idempotente.

alter table public.table_orders add column if not exists service_type text;
alter table public.table_orders add column if not exists customer_phone text;
alter table public.table_orders add column if not exists pickup_at timestamptz;

update public.table_orders
   set service_type = case when table_id is not null then 'table' else 'counter' end
 where service_type is null;

alter table public.table_orders alter column service_type set default 'counter';
alter table public.table_orders alter column service_type set not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'table_orders_service_type_check') then
    alter table public.table_orders add constraint table_orders_service_type_check
      check (service_type in ('table', 'counter', 'pickup'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'table_orders_customer_phone_check') then
    alter table public.table_orders add constraint table_orders_customer_phone_check
      check (customer_phone is null or length(customer_phone) <= 30);
  end if;
end;
$$;

-- Assinatura nova (com tipo, telefone e horário). A antiga sai para não haver duas versões.
drop function if exists public.open_table_order(uuid, uuid, text, integer, text);

create or replace function public.open_table_order(
  p_branch uuid, p_table uuid, p_label text default null, p_guests integer default 1, p_customer_name text default null,
  p_service_type text default null, p_customer_phone text default null, p_pickup_at timestamptz default null
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare a record; v_label text; v_code integer; v_id uuid; v_type text;
begin
  select * into a from public.restaurant_actor(p_branch);
  v_type := case when p_table is not null then 'table' else coalesce(p_service_type, 'counter') end;
  if v_type not in ('table', 'counter', 'pickup') then raise exception 'Tipo de comanda inválido.'; end if;

  if v_type = 'table' then
    if p_table is null then raise exception 'Escolha a mesa.'; end if;
    select label into v_label from restaurant_tables
     where id = p_table and branch_id = p_branch and organization_id = a.org_id and active;
    if v_label is null then raise exception 'Mesa não encontrada nesta filial.'; end if;
    if exists (select 1 from table_orders where table_id = p_table and status in ('open', 'bill_requested')) then
      raise exception 'A mesa % já tem uma comanda aberta.', v_label;
    end if;
    v_label := 'Mesa ' || v_label;
  elsif v_type = 'pickup' then
    if nullif(btrim(p_customer_name), '') is null then raise exception 'Informe o nome de quem vai retirar.'; end if;
    if nullif(btrim(p_customer_phone), '') is null then raise exception 'Informe o telefone de quem vai retirar.'; end if;
    v_label := 'Retirada';
  else
    v_label := coalesce(nullif(btrim(p_label), ''), 'Balcão');
  end if;

  perform pg_advisory_xact_lock(hashtext('table_orders:' || p_branch::text));
  -- O código reinicia todo dia: no balcão ele é a senha chamada no painel.
  select coalesce(max(code), 0) + 1 into v_code from table_orders
   where branch_id = p_branch and opened_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  insert into table_orders (organization_id, branch_id, table_id, service_type, code, label, guests, customer_name,
                            customer_phone, pickup_at, opened_by, opened_by_name)
  values (a.org_id, p_branch, case when v_type = 'table' then p_table end, v_type, v_code, v_label,
          greatest(1, least(coalesce(p_guests, 1), 99)), nullif(btrim(p_customer_name), ''),
          left(nullif(btrim(p_customer_phone), ''), 30),
          case when v_type = 'pickup' then coalesce(p_pickup_at, now() + interval '30 minutes') end,
          a.profile_id, a.profile_name)
  returning id into v_id;
  return v_id;
end;
$$;

-- Levar uma comanda de balcão/retirada para uma mesa a transforma em comanda de mesa.
create or replace function public.update_table_order(
  p_order uuid, p_table uuid default null, p_guests integer default null,
  p_customer_name text default null, p_bill_requested boolean default null
) returns void
language plpgsql security definer set search_path = public
as $$
declare o record; v_label text;
begin
  select * into o from public.table_order_for_update(p_order);
  if o.status not in ('open', 'bill_requested') then raise exception 'Esta comanda já foi encerrada.'; end if;
  if p_table is not null then
    select label into v_label from restaurant_tables where id = p_table and branch_id = o.branch_id and active;
    if v_label is null then raise exception 'Mesa não encontrada nesta filial.'; end if;
    if exists (select 1 from table_orders where table_id = p_table and status in ('open', 'bill_requested') and id <> p_order) then
      raise exception 'A mesa % já está ocupada.', v_label;
    end if;
    update table_orders set table_id = p_table, service_type = 'table', pickup_at = null,
                            label = 'Mesa ' || v_label, updated_at = now()
     where id = p_order;
  end if;
  update table_orders set
    guests = coalesce(greatest(1, least(p_guests, 99)), guests),
    customer_name = case when p_customer_name is null then customer_name else nullif(btrim(p_customer_name), '') end,
    status = case when p_bill_requested is null then status when p_bill_requested then 'bill_requested' else 'open' end,
    updated_at = now()
  where id = p_order;
end;
$$;

revoke all on function public.open_table_order(uuid, uuid, text, integer, text, text, text, timestamptz) from public, anon;
grant execute on function public.open_table_order(uuid, uuid, text, integer, text, text, text, timestamptz) to authenticated;
revoke all on function public.update_table_order(uuid, uuid, integer, text, boolean) from public, anon;
grant execute on function public.update_table_order(uuid, uuid, integer, text, boolean) to authenticated;

notify pgrst, 'reload schema';
