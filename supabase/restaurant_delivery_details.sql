-- Delivery completo: endereço em campos (CEP, rua, número, bairro, complemento, referência),
-- forma de pagamento (com troco) e observação do pedido.
-- Rodar DEPOIS de restaurant_delivery_reservations.sql. Idempotente.

alter table public.table_orders add column if not exists delivery_details jsonb;
alter table public.table_orders add column if not exists delivery_payment text;
alter table public.table_orders add column if not exists delivery_change_for numeric(12,2);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'table_orders_delivery_payment_check') then
    alter table public.table_orders add constraint table_orders_delivery_payment_check
      check (delivery_payment is null or delivery_payment in ('cash', 'pix', 'credit', 'debit', 'paid'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'table_orders_delivery_details_check') then
    alter table public.table_orders add constraint table_orders_delivery_details_check
      check (delivery_details is null or (jsonb_typeof(delivery_details) = 'object' and length(delivery_details::text) <= 2000));
  end if;
end;
$$;

-- Busca do cliente pelo telefone (último endereço usado).
create index if not exists table_orders_delivery_phone_idx
  on public.table_orders(branch_id, customer_phone, opened_at desc) where service_type = 'delivery';

drop function if exists public.open_delivery_order(uuid, text, text, text, numeric, timestamptz);
create or replace function public.open_delivery_order(
  p_branch uuid, p_customer_name text, p_customer_phone text, p_address text,
  p_fee numeric default 0, p_eta timestamptz default null,
  p_details jsonb default null, p_payment text default null, p_change_for numeric default null, p_notes text default null
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare a record; v_code integer; v_id uuid; v_fee numeric := round(coalesce(p_fee, 0), 2);
        v_change numeric := round(p_change_for, 2);
begin
  select * into a from public.restaurant_actor(p_branch, 'pos_tables');
  if nullif(btrim(p_customer_name), '') is null then raise exception 'Informe o nome do cliente.'; end if;
  if nullif(btrim(p_customer_phone), '') is null then raise exception 'Informe o telefone do cliente.'; end if;
  if length(btrim(coalesce(p_address, ''))) < 5 then raise exception 'Informe o endereço de entrega.'; end if;
  if v_fee < 0 or v_fee > 500 then raise exception 'Taxa de entrega inválida.'; end if;
  if p_payment is not null and p_payment not in ('cash', 'pix', 'credit', 'debit', 'paid') then
    raise exception 'Forma de pagamento inválida.';
  end if;
  if v_change is not null and (v_change <= 0 or v_change > 10000 or coalesce(p_payment, '') <> 'cash') then
    raise exception 'Troco só vale para pagamento em dinheiro.';
  end if;
  if p_details is not null and jsonb_typeof(p_details) <> 'object' then raise exception 'Endereço inválido.'; end if;

  perform pg_advisory_xact_lock(hashtext('table_orders:' || p_branch::text));
  select coalesce(max(code), 0) + 1 into v_code from table_orders
   where branch_id = p_branch and opened_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';

  insert into table_orders (organization_id, branch_id, table_id, service_type, code, label, guests, customer_name,
                            customer_phone, pickup_at, delivery_address, delivery_fee, delivery_details,
                            delivery_payment, delivery_change_for, notes, opened_by, opened_by_name)
  values (a.org_id, p_branch, null, 'delivery', v_code, 'Delivery', 1, left(btrim(p_customer_name), 60),
          left(btrim(p_customer_phone), 30), coalesce(p_eta, now() + interval '45 minutes'),
          left(btrim(p_address), 300), v_fee, p_details, p_payment, v_change,
          left(nullif(btrim(p_notes), ''), 300), a.profile_id, a.profile_name)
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

-- Trocar a forma de pagamento depois (o cliente mudou de ideia ao telefone).
create or replace function public.set_delivery_payment(p_order uuid, p_payment text, p_change_for numeric default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare o record; v_change numeric := round(p_change_for, 2);
begin
  select * into o from public.table_order_for_update(p_order, 'pos_tables');
  if o.status not in ('open', 'bill_requested') then raise exception 'Este pedido já foi encerrado.'; end if;
  if p_payment is not null and p_payment not in ('cash', 'pix', 'credit', 'debit', 'paid') then
    raise exception 'Forma de pagamento inválida.';
  end if;
  if v_change is not null and (v_change <= 0 or v_change > 10000 or coalesce(p_payment, '') <> 'cash') then
    raise exception 'Troco só vale para pagamento em dinheiro.';
  end if;
  update table_orders set delivery_payment = p_payment, delivery_change_for = v_change, updated_at = now()
   where id = p_order and service_type = 'delivery';
end;
$$;

revoke all on function public.open_delivery_order(uuid, text, text, text, numeric, timestamptz, jsonb, text, numeric, text) from public, anon;
grant execute on function public.open_delivery_order(uuid, text, text, text, numeric, timestamptz, jsonb, text, numeric, text) to authenticated;
revoke all on function public.set_delivery_payment(uuid, text, numeric) from public, anon;
grant execute on function public.set_delivery_payment(uuid, text, numeric) to authenticated;

notify pgrst, 'reload schema';
