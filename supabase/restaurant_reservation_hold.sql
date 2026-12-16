-- Mesa reservada não aceita pedidos.
-- Da 2 h antes do horário da reserva até 1 h depois (ou até marcar Chegou / Não veio / Cancelar), a mesa fica
-- guardada para a reserva:
-- - ninguém abre comanda nela nem leva outra comanda para ela (gatilho em table_orders: vale para todos os caminhos);
-- - o QR Code da mesa não aceita pedido pelo celular (gatilho em restaurant_online_orders);
-- - public_menu avisa o cliente ('reserved') e desliga o pedido pelo celular.
-- Comanda que já estava aberta na mesa continua normal.
-- "Chegou" marca a reserva como seated ANTES de abrir a comanda, então a própria reserva passa.
-- Rodar depois de restaurant_menu_branding.sql. Idempotente.

-- Reserva que está segurando a mesa agora (null se nenhuma). As janelas também estão em
-- unyx-enterprise/src/features/restaurant/reservations.ts (HOLD_BEFORE_MIN / HOLD_AFTER_MIN).
create or replace function public.restaurant_table_hold(p_table uuid)
returns table (reservation_id uuid, customer_name text, reserved_for timestamptz)
language sql stable security definer set search_path = public
as $$
  select r.id, r.customer_name, r.reserved_for
    from restaurant_reservations r
   where r.table_id = p_table and r.status = 'booked'
     and r.reserved_for between now() - interval '60 minutes' and now() + interval '120 minutes'
   order by r.reserved_for
   limit 1;
$$;
revoke all on function public.restaurant_table_hold(uuid) from public, anon, authenticated;

create or replace function public.restaurant_hold_message(p_label text, p_name text, p_at timestamptz)
returns text
language sql stable
as $$
  select format('A mesa %s está reservada para %s às %s. Use "Chegou" na reserva ou escolha outra mesa.',
                p_label, p_name, to_char(p_at at time zone 'America/Sao_Paulo', 'HH24:MI'));
$$;

-- ---------------------------------------------------------------- comandas
create or replace function public.table_orders_respect_reservation()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare h record; v_label text;
begin
  if new.table_id is null or new.status not in ('open', 'bill_requested') then return new; end if;
  if tg_op = 'UPDATE' and old.table_id is not distinct from new.table_id then return new; end if;
  -- Mesa já ocupada (ex.: separar a conta cria outra comanda na mesma mesa): a reserva não interfere.
  if exists (select 1 from table_orders where table_id = new.table_id and status in ('open', 'bill_requested') and id <> new.id) then
    return new;
  end if;
  select * into h from public.restaurant_table_hold(new.table_id);
  if h.reservation_id is not null then
    select label into v_label from restaurant_tables where id = new.table_id;
    raise exception '%', public.restaurant_hold_message(coalesce(v_label, ''), h.customer_name, h.reserved_for);
  end if;
  return new;
end;
$$;

drop trigger if exists table_orders_respect_reservation on public.table_orders;
create trigger table_orders_respect_reservation
before insert or update of table_id on public.table_orders
for each row execute function public.table_orders_respect_reservation();

-- ---------------------------------------------------------------- pedido pelo celular (QR da mesa)
create or replace function public.online_orders_respect_reservation()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare h record;
begin
  if new.table_id is null then return new; end if;
  -- Quem já está sentado (comanda aberta) continua pedindo normalmente.
  if exists (select 1 from table_orders where table_id = new.table_id and status in ('open', 'bill_requested')) then
    return new;
  end if;
  select * into h from public.restaurant_table_hold(new.table_id);
  if h.reservation_id is not null then
    raise exception 'Esta mesa está reservada agora. Fale com o garçom para escolher outra mesa.';
  end if;
  return new;
end;
$$;

drop trigger if exists online_orders_respect_reservation on public.restaurant_online_orders;
create trigger online_orders_respect_reservation
before insert on public.restaurant_online_orders
for each row execute function public.online_orders_respect_reservation();

-- ---------------------------------------------------------------- cardápio público: avisa que a mesa está reservada
create or replace function public.public_menu(p_org uuid, p_branch uuid default null, p_table uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_org record; v_branch_id uuid := p_branch; v_branch text; v_table text; v_mode text := 'off';
        q_org uuid; q_table uuid; q_branch uuid; v_reserved boolean := false;
        v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select id, coalesce(nullif(btrim(trade_name), ''), name) as name, segment,
         menu_logo_url, menu_cover_url, menu_tagline, menu_theme into v_org
    from organizations where id = p_org;
  if v_org.id is null or v_org.segment <> 'restaurant' then return null; end if;
  if p_table is not null then
    select t.table_id, t.label, t.branch_id, t.org_id, t.mode into q_table, v_table, q_branch, q_org, v_mode
      from public.restaurant_qr_table(p_table) t;
    if v_table is not null and q_org = p_org then
      v_branch_id := q_branch;
      v_reserved := exists (select 1 from public.restaurant_table_hold(q_table))
                    and not exists (select 1 from table_orders where table_id = q_table and status in ('open', 'bill_requested'));
    else
      v_table := null; v_mode := 'off';
    end if;
  end if;
  if v_branch_id is not null then
    select name into v_branch from branches where id = v_branch_id and organization_id = p_org and active;
  end if;
  return jsonb_build_object(
    'store', v_org.name,
    'branch', v_branch,
    'logo', v_org.menu_logo_url,
    'cover', v_org.menu_cover_url,
    'tagline', v_org.menu_tagline,
    'theme', v_org.menu_theme,
    'table', v_table,
    'reserved', v_reserved,
    'ordering', v_table is not null and coalesce(v_mode, 'off') <> 'off' and not v_reserved,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'description', p.description, 'price', p.price,
               'section', coalesce(c.name, nullif(btrim(p.category), ''), 'Outros'),
               'section_sort', coalesce(c.sort_order, 0), 'sort', p.menu_sort,
               'image_url', p.image_url, 'sold_out', p.sold_out_on is not distinct from v_today,
               'options', coalesce(p.option_groups, '[]'::jsonb))
             order by coalesce(c.sort_order, 0), coalesce(c.name, p.category), p.menu_sort, p.name)
        from products p
        left join product_categories c on c.id = p.category_id
       where p.organization_id = p_org and p.active and p.menu_item is not false and p.price > 0
         and p.show_online and coalesce(c.show_online, true)
         and (p.branch_id is null or v_branch_id is null or p.branch_id = v_branch_id)
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.public_menu(uuid, uuid, uuid) from public;
grant execute on function public.public_menu(uuid, uuid, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
