-- Delivery do restaurante no Controle de Entregas.
-- O restaurante trabalha o delivery no PDV (aba Delivery: table_orders com service_type 'delivery'),
-- e o Controle de Entregas lê delivery_orders. Cada pedido de delivery do restaurante ganha um card
-- espelho (source 'restaurant', table_order_id), mantido em dia por gatilhos:
--   PDV -> Entregas: itens, total, taxa, pagamento, cozinha pronta, saiu, conta fechada, cancelado;
--   Entregas -> PDV: arrastar para "Em rota" marca que saiu; voltar tira a saída.
-- Rodar depois de restaurant_home_orders.sql. Idempotente.

alter table public.delivery_orders add column if not exists table_order_id uuid references public.table_orders(id) on delete set null;
create unique index if not exists delivery_orders_table_order_uq on public.delivery_orders(table_order_id) where table_order_id is not null;

do $$
begin
  alter table public.delivery_orders drop constraint if exists delivery_orders_source_check;
  alter table public.delivery_orders add constraint delivery_orders_source_check
    check (source in ('manual', 'pos', 'restaurant'));
end;
$$;

create or replace function public.sync_restaurant_delivery(p_order uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  o record;
  d jsonb;
  v_items jsonb;
  v_total numeric;
  v_fee numeric;
  v_kitchen_done boolean;
  v_status text;
  v_current text;
  v_code text;
begin
  select * into o from table_orders where id = p_order;
  if not found or o.service_type <> 'delivery' then return; end if;
  d := coalesce(o.delivery_details, '{}'::jsonb);

  select coalesce(jsonb_agg(jsonb_build_object('name', i.product_name, 'quantity', i.quantity, 'unit_price', i.unit_price) order by i.created_at)
                    filter (where i.product_id is not null or i.product_name <> 'Taxa de entrega'), '[]'::jsonb),
         coalesce(sum(i.quantity * i.unit_price), 0),
         bool_and(i.station = 'none' or i.status in ('ready', 'delivered'))
    into v_items, v_total, v_kitchen_done
    from table_order_items i
   where i.order_id = p_order and i.status <> 'cancelled';
  v_fee := coalesce(o.delivery_fee, 0);

  select status into v_current from delivery_orders where table_order_id = p_order;
  v_status := case
    when o.status = 'cancelled' then 'cancelled'
    when o.status = 'closed' then 'delivered'
    -- Entregue, não entregue ou cancelado pelo Controle de Entregas: fica assim até a conta fechar no PDV.
    when v_current in ('delivered', 'failed', 'cancelled') then v_current
    when o.dispatched_at is not null then 'out_for_delivery'
    when jsonb_array_length(v_items) > 0 and coalesce(v_kitchen_done, false) then 'ready_for_dispatch'
    else 'preparing'
  end;

  v_code := 'Pedido #' || o.code || case when o.online_code is not null then ' (online #' || o.online_code || ')' else '' end;

  insert into delivery_orders as t (
    organization_id, branch_id, table_order_id, source, status, priority, customer_name, customer_phone,
    address_line, neighborhood, city, reference, postal_code, address_number, complement,
    delivery_fee, order_amount, total_amount, payment_status, estimated_delivery_at,
    dispatched_at, delivered_at, cancelled_at, notes, items)
  values (
    o.organization_id, o.branch_id, o.id, 'restaurant', v_status, 'normal', coalesce(o.customer_name, 'Cliente'), o.customer_phone,
    case when nullif(d ->> 'street', '') is not null then d ->> 'street' else o.delivery_address end,
    nullif(d ->> 'district', ''), nullif(d ->> 'city', ''), nullif(d ->> 'reference', ''), nullif(d ->> 'cep', ''),
    case when nullif(d ->> 'street', '') is not null then nullif(d ->> 'number', '') end, nullif(d ->> 'complement', ''),
    v_fee, greatest(v_total - v_fee, 0), v_total,
    case when o.delivery_payment = 'paid' or o.status = 'closed' then 'paid' else 'collect_on_delivery' end,
    o.pickup_at, o.dispatched_at,
    case when v_status = 'delivered' then coalesce(o.closed_at, now()) end,
    case when v_status = 'cancelled' then coalesce(o.closed_at, now()) end,
    v_code, v_items)
  on conflict (table_order_id) where table_order_id is not null do update set
    status = excluded.status,
    customer_name = excluded.customer_name,
    customer_phone = excluded.customer_phone,
    address_line = excluded.address_line,
    neighborhood = excluded.neighborhood,
    city = excluded.city,
    reference = excluded.reference,
    postal_code = excluded.postal_code,
    address_number = excluded.address_number,
    complement = excluded.complement,
    delivery_fee = excluded.delivery_fee,
    order_amount = excluded.order_amount,
    total_amount = excluded.total_amount,
    payment_status = excluded.payment_status,
    estimated_delivery_at = excluded.estimated_delivery_at,
    dispatched_at = excluded.dispatched_at,
    delivered_at = coalesce(t.delivered_at, excluded.delivered_at),
    cancelled_at = excluded.cancelled_at,
    notes = excluded.notes,
    items = excluded.items,
    updated_at = now()
  where (t.status, t.total_amount, t.items, t.payment_status, t.dispatched_at, t.address_line, t.estimated_delivery_at)
        is distinct from (excluded.status, excluded.total_amount, excluded.items, excluded.payment_status, excluded.dispatched_at,
                          excluded.address_line, excluded.estimated_delivery_at);
end;
$$;

revoke all on function public.sync_restaurant_delivery(uuid) from public, anon, authenticated;

-- PDV -> Controle de Entregas
create or replace function public.trg_table_order_delivery_sync()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_table_name = 'table_orders' then
    if new.service_type = 'delivery' then perform public.sync_restaurant_delivery(new.id); end if;
  else
    perform public.sync_restaurant_delivery(coalesce(new.order_id, old.order_id));
  end if;
  return null;
end;
$$;

drop trigger if exists table_orders_delivery_sync on public.table_orders;
create trigger table_orders_delivery_sync after insert or update on public.table_orders
  for each row execute function public.trg_table_order_delivery_sync();

drop trigger if exists table_order_items_delivery_sync on public.table_order_items;
create trigger table_order_items_delivery_sync after insert or update or delete on public.table_order_items
  for each row execute function public.trg_table_order_delivery_sync();

-- Controle de Entregas -> PDV (só quando a pessoa move o card; não quando o próprio espelho atualiza)
create or replace function public.trg_delivery_order_to_restaurant()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if pg_trigger_depth() > 1 or new.table_order_id is null or new.status is not distinct from old.status then
    return null;
  end if;
  if new.status = 'out_for_delivery' then
    update table_orders set dispatched_at = now(), updated_at = now()
     where id = new.table_order_id and dispatched_at is null and status in ('open', 'bill_requested');
  elsif new.status in ('pending', 'preparing', 'ready_for_dispatch') then
    update table_orders set dispatched_at = null, updated_at = now()
     where id = new.table_order_id and dispatched_at is not null and status in ('open', 'bill_requested');
  end if;
  return null;
end;
$$;

drop trigger if exists delivery_orders_to_restaurant on public.delivery_orders;
create trigger delivery_orders_to_restaurant after update of status on public.delivery_orders
  for each row execute function public.trg_delivery_order_to_restaurant();

-- Pedidos de delivery que já estão abertos entram agora.
do $$
declare r record;
begin
  for r in select id from table_orders where service_type = 'delivery' and status in ('open', 'bill_requested') loop
    perform public.sync_restaurant_delivery(r.id);
  end loop;
end;
$$;

notify pgrst, 'reload schema';
