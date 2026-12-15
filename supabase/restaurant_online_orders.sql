-- Cardápio digital: o que aparece para o cliente, pedido pelo celular (QR Code da mesa) e chamar o garçom.
-- Rodar DEPOIS de restaurant_menu_and_bills.sql e restaurant_delivery_reservations.sql.
--
-- Segurança: o cliente não tem login. Ele só fala com o banco por quatro funções públicas
-- (public_menu, public_place_order, public_online_orders, public_call_waiter), que conferem tudo:
-- a mesa vem de um código secreto do QR (qr_token), o preço vem do cadastro, há limite de pedidos
-- por mesa e o pedido entra como "aguardando" até o garçom aceitar (ou aceite automático, se o dono ligar).

-- ---------------------------------------------------------------- o que aparece no cardápio digital
alter table public.products add column if not exists show_online boolean not null default true;
alter table public.product_categories add column if not exists show_online boolean not null default true;

-- ---------------------------------------------------------------- QR Code por mesa
alter table public.restaurant_tables add column if not exists qr_token uuid not null default gen_random_uuid();
create unique index if not exists restaurant_tables_qr_token_uq on public.restaurant_tables(qr_token);

-- ---------------------------------------------------------------- configuração por filial
create table if not exists public.restaurant_settings (
  branch_id uuid primary key references public.branches(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  -- off: só mostra o cardápio | approve: o garçom aceita cada pedido | auto: entra direto na comanda
  online_orders text not null default 'off' check (online_orders in ('off', 'approve', 'auto')),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- pedidos feitos pelo cliente
create table if not exists public.restaurant_online_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  table_id uuid references public.restaurant_tables(id) on delete set null,
  table_label text not null,
  customer_name text check (customer_name is null or length(customer_name) <= 60),
  -- [{product_id, quantity, notes, options:[ids], name, option_names, unit_price}] (cópia do que o cliente viu)
  items jsonb not null,
  total numeric(12,2) not null default 0,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  reject_reason text check (reject_reason is null or length(reject_reason) <= 200),
  order_id uuid references public.table_orders(id) on delete set null,
  item_ids uuid[] not null default '{}',
  decided_by_name text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists restaurant_online_orders_branch_idx
  on public.restaurant_online_orders(branch_id, status, created_at desc);
create index if not exists restaurant_online_orders_table_idx
  on public.restaurant_online_orders(table_id, created_at desc);

-- ---------------------------------------------------------------- chamar o garçom / pedir a conta
create table if not exists public.restaurant_table_calls (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  table_id uuid references public.restaurant_tables(id) on delete cascade,
  table_label text not null,
  kind text not null check (kind in ('waiter', 'bill')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by_name text
);
create index if not exists restaurant_table_calls_open_idx
  on public.restaurant_table_calls(branch_id, created_at desc) where resolved_at is null;

-- ---------------------------------------------------------------- RLS: equipe lê a sua filial; gravação só por função
do $$
declare t text;
begin
  foreach t in array array['restaurant_settings', 'restaurant_online_orders', 'restaurant_table_calls'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated
                    using (organization_id = public.current_organization_id()
                           and public.can_read_branch(branch_id)
                           and (public.has_permission(''pos_sell'') or public.has_permission(''pos_tables'')
                                or public.has_permission(''pos_products'') or public.has_permission(''production_orders'')))',
                   t || '_read', t);
    execute format('revoke insert, update, delete on public.%I from anon, authenticated', t);
    execute format('revoke select on public.%I from anon', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------- configuração (dono / gerente)
create or replace function public.save_restaurant_settings(p_branch uuid, p_online_orders text)
returns void
language plpgsql security definer set search_path = public
as $$
declare a record;
begin
  select * into a from public.restaurant_actor(p_branch, 'pos_products');
  if p_online_orders not in ('off', 'approve', 'auto') then raise exception 'Opção inválida.'; end if;
  insert into restaurant_settings (branch_id, organization_id, online_orders)
  values (p_branch, a.org_id, p_online_orders)
  on conflict (branch_id) do update set online_orders = excluded.online_orders, updated_at = now();
end;
$$;

-- Troca o código do QR de uma mesa (o QR antigo para de funcionar).
create or replace function public.reset_table_qr(p_table uuid)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare v_branch uuid; v_token uuid := gen_random_uuid();
begin
  select branch_id into v_branch from restaurant_tables
   where id = p_table and organization_id = public.current_organization_id() and active;
  if v_branch is null then raise exception 'Mesa não encontrada.'; end if;
  perform public.restaurant_actor(v_branch, 'pos_products');
  update restaurant_tables set qr_token = v_token, updated_at = now() where id = p_table;
  return v_token;
end;
$$;

-- ---------------------------------------------------------------- auxiliar: mesa do QR
create or replace function public.restaurant_qr_table(p_token uuid)
returns table (table_id uuid, label text, branch_id uuid, org_id uuid, mode text)
language sql stable security definer set search_path = public
as $$
  select t.id, t.label, t.branch_id, t.organization_id, coalesce(s.online_orders, 'off')
    from restaurant_tables t
    join organizations o on o.id = t.organization_id and o.segment = 'restaurant'
    join branches b on b.id = t.branch_id and b.active
    left join restaurant_settings s on s.branch_id = t.branch_id
   where p_token is not null and t.qr_token = p_token and t.active
     and public.has_module(t.organization_id, 'unyx_pos');
$$;
revoke all on function public.restaurant_qr_table(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- cardápio público (agora com a mesa do QR)
drop function if exists public.public_menu(uuid, uuid);
create or replace function public.public_menu(p_org uuid, p_branch uuid default null, p_table uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_org record; v_branch_id uuid := p_branch; v_branch text; v_table text; v_mode text := 'off';
        q_org uuid; q_branch uuid;
        v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select id, coalesce(nullif(btrim(trade_name), ''), name) as name, segment into v_org
    from organizations where id = p_org;
  if v_org.id is null or v_org.segment <> 'restaurant' then return null; end if;
  if p_table is not null then
    select t.label, t.branch_id, t.org_id, t.mode into v_table, q_branch, q_org, v_mode
      from public.restaurant_qr_table(p_table) t;
    if v_table is not null and q_org = p_org then
      v_branch_id := q_branch;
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
    'table', v_table,
    'ordering', v_table is not null and coalesce(v_mode, 'off') <> 'off',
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

-- ---------------------------------------------------------------- cliente envia o pedido
-- p_items: [{product_id, quantity, notes?, options?: [ids]}]. Devolve o id do pedido (o cliente guarda para acompanhar).
create or replace function public.public_place_order(p_table uuid, p_customer_name text, p_items jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare q record; v_item jsonb; p record; v_qty int; v_total_qty int := 0; v_lines jsonb := '[]'::jsonb;
        v_total numeric := 0; v_chosen text[]; v_known text[]; v_group jsonb; v_opt jsonb; v_in_group int;
        v_extra numeric; v_names text[]; v_id uuid; v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select * into q from public.restaurant_qr_table(p_table);
  if q.table_id is null then raise exception 'QR Code inválido. Peça ajuda ao garçom.'; end if;
  if q.mode = 'off' then raise exception 'Pedidos pelo celular estão desligados. Faça o pedido com o garçom.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'O pedido está vazio.'; end if;
  if jsonb_array_length(p_items) > 30 then raise exception 'Pedido grande demais. Divida em partes ou chame o garçom.'; end if;

  perform pg_advisory_xact_lock(hashtext('online_orders:' || q.table_id::text));
  if (select count(*) from restaurant_online_orders
       where table_id = q.table_id and created_at > now() - interval '10 minutes') >= 6 then
    raise exception 'Muitos pedidos seguidos desta mesa. Aguarde um pouco ou chame o garçom.';
  end if;
  if (select count(*) from restaurant_online_orders where branch_id = q.branch_id and status = 'pending') >= 60 then
    raise exception 'Muitos pedidos aguardando. Chame o garçom.';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    begin
      v_qty := (v_item->>'quantity')::int;
    exception when others then
      raise exception 'Quantidade inválida.';
    end;
    if v_qty is null or v_qty < 1 or v_qty > 20 then raise exception 'Quantidade inválida (de 1 a 20 por item).'; end if;
    v_total_qty := v_total_qty + v_qty;
    if v_total_qty > 60 then raise exception 'Pedido grande demais. Chame o garçom.'; end if;

    select pr.id, pr.name, pr.price, pr.option_groups, pr.sold_out_on into p
      from products pr left join product_categories c on c.id = pr.category_id
     where pr.id = nullif(v_item->>'product_id', '')::uuid and pr.organization_id = q.org_id
       and pr.active and pr.menu_item is not false and pr.price > 0
       and pr.show_online and coalesce(c.show_online, true)
       and (pr.branch_id is null or pr.branch_id = q.branch_id);
    if p.id is null then raise exception 'Um item saiu do cardápio. Atualize a página.'; end if;
    if p.sold_out_on is not distinct from v_today then raise exception '% está esgotado hoje.', p.name; end if;

    select coalesce(array_agg(distinct x), '{}') into v_chosen
      from jsonb_array_elements_text(case when jsonb_typeof(v_item->'options') = 'array' then v_item->'options' else '[]'::jsonb end) x;
    select coalesce(array_agg(op->>'id'), '{}') into v_known
      from jsonb_array_elements(coalesce(p.option_groups, '[]'::jsonb)) g, jsonb_array_elements(g->'options') op;
    if exists (select 1 from unnest(v_chosen) c where c <> all(v_known)) then
      raise exception 'As opções de % mudaram. Atualize a página.', p.name;
    end if;
    v_extra := 0; v_names := '{}';
    for v_group in select * from jsonb_array_elements(coalesce(p.option_groups, '[]'::jsonb)) loop
      v_in_group := 0;
      for v_opt in select * from jsonb_array_elements(v_group->'options') loop
        if (v_opt->>'id') = any(v_chosen) then
          v_in_group := v_in_group + 1;
          v_extra := v_extra + (v_opt->>'price')::numeric;
          v_names := v_names || (v_opt->>'name');
        end if;
      end loop;
      if v_in_group < (v_group->>'min')::int then
        raise exception '%: escolha % em "%".', p.name,
          case when (v_group->>'min')::int = 1 then 'uma opção' else (v_group->>'min') || ' opções' end, v_group->>'name';
      end if;
      if v_in_group > (v_group->>'max')::int then
        raise exception '%: no máximo % em "%".', p.name, v_group->>'max', v_group->>'name';
      end if;
    end loop;

    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'product_id', p.id, 'quantity', v_qty, 'options', to_jsonb(v_chosen),
      'notes', nullif(left(btrim(coalesce(v_item->>'notes', '')), 140), ''),
      'name', p.name, 'option_names', to_jsonb(v_names), 'unit_price', p.price + v_extra));
    v_total := v_total + (p.price + v_extra) * v_qty;
  end loop;

  insert into restaurant_online_orders (organization_id, branch_id, table_id, table_label, customer_name, items, total)
  values (q.org_id, q.branch_id, q.table_id, q.label, left(nullif(btrim(p_customer_name), ''), 60), v_lines, v_total)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------- cliente acompanha os pedidos que enviou
-- O id do pedido é o "comprovante": só quem enviou (e guardou o id no celular) consegue consultar.
create or replace function public.public_online_orders(p_ids uuid[])
returns jsonb
language sql stable security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'status', r.status, 'reject_reason', r.reject_reason, 'created_at', r.created_at,
           'total', r.total, 'table', r.table_label,
           'items', case when r.status = 'accepted' then coalesce((
               select jsonb_agg(jsonb_build_object('name', public.table_item_display_name(i.product_name, i.options),
                                                   'quantity', i.quantity, 'status', i.status) order by i.created_at)
                 from table_order_items i where i.id = any(r.item_ids)), '[]'::jsonb)
             else (select jsonb_agg(jsonb_build_object(
                     'name', (x->>'name') || coalesce(' (' || (select string_agg(n, ', ') from jsonb_array_elements_text(x->'option_names') n) || ')', ''),
                     'quantity', (x->>'quantity')::numeric, 'status', null))
                     from jsonb_array_elements(r.items) x)
           end) order by r.created_at desc), '[]'::jsonb)
    from restaurant_online_orders r
   where r.id = any(p_ids[1:20]) and r.created_at > now() - interval '1 day';
$$;

-- ---------------------------------------------------------------- cliente chama o garçom / pede a conta
create or replace function public.public_call_waiter(p_table uuid, p_kind text)
returns void
language plpgsql security definer set search_path = public
as $$
declare q record;
begin
  if p_kind not in ('waiter', 'bill') then raise exception 'Chamada inválida.'; end if;
  select * into q from public.restaurant_qr_table(p_table);
  if q.table_id is null then raise exception 'QR Code inválido. Peça ajuda ao garçom.'; end if;
  if q.mode = 'off' then raise exception 'Chame o garçom pessoalmente.'; end if;
  perform pg_advisory_xact_lock(hashtext('table_calls:' || q.table_id::text));
  if exists (select 1 from restaurant_table_calls where table_id = q.table_id and kind = p_kind and resolved_at is null) then
    return; -- já está chamando
  end if;
  if (select count(*) from restaurant_table_calls where table_id = q.table_id and created_at > now() - interval '10 minutes') >= 8 then
    raise exception 'Já avisamos a equipe. Aguarde um instante.';
  end if;
  insert into restaurant_table_calls (organization_id, branch_id, table_id, table_label, kind)
  values (q.org_id, q.branch_id, q.table_id, q.label, p_kind);
  if p_kind = 'bill' then
    update table_orders set status = 'bill_requested', updated_at = now()
     where table_id = q.table_id and status = 'open';
  end if;
end;
$$;

-- ---------------------------------------------------------------- equipe: aceitar / recusar / atender
create or replace function public.accept_online_order(p_id uuid)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare r record; a record; v_order uuid; v_items jsonb; v_ids uuid[];
begin
  select * into r from restaurant_online_orders
   where id = p_id and organization_id = public.current_organization_id() for update;
  if r.id is null then raise exception 'Pedido não encontrado.'; end if;
  select * into a from public.restaurant_actor(r.branch_id, 'pos_tables');
  if r.status <> 'pending' then
    raise exception 'Este pedido já foi %.', case when r.status = 'accepted' then 'aceito' else 'recusado' end;
  end if;
  if r.table_id is null then raise exception 'A mesa deste pedido foi removida. Recuse o pedido.'; end if;

  select id into v_order from table_orders where table_id = r.table_id and status in ('open', 'bill_requested');
  if v_order is null then
    v_order := public.open_table_order(r.branch_id, r.table_id, null, 1, r.customer_name);
  end if;
  select jsonb_agg(jsonb_build_object('product_id', x->>'product_id', 'quantity', x->'quantity',
                                      'notes', x->>'notes', 'options', coalesce(x->'options', '[]'::jsonb)))
    into v_items from jsonb_array_elements(r.items) x;
  perform public.add_table_order_items(v_order, v_items);

  select coalesce(array_agg(id), '{}') into v_ids from table_order_items where order_id = v_order and created_at = now();
  update table_order_items set added_by_name = left('Celular' || coalesce(' · ' || r.customer_name, ''), 80)
   where id = any(v_ids);
  update restaurant_online_orders set status = 'accepted', order_id = v_order, item_ids = v_ids,
         decided_at = now(), decided_by_name = a.profile_name
   where id = p_id;
  return v_order;
end;
$$;

create or replace function public.reject_online_order(p_id uuid, p_reason text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare r record; a record;
begin
  select * into r from restaurant_online_orders
   where id = p_id and organization_id = public.current_organization_id() for update;
  if r.id is null then raise exception 'Pedido não encontrado.'; end if;
  select * into a from public.restaurant_actor(r.branch_id, 'pos_tables');
  if r.status <> 'pending' then raise exception 'Este pedido já foi respondido.'; end if;
  update restaurant_online_orders set status = 'rejected', reject_reason = left(nullif(btrim(p_reason), ''), 200),
         decided_at = now(), decided_by_name = a.profile_name
   where id = p_id;
end;
$$;

create or replace function public.resolve_table_call(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare r record; a record;
begin
  select * into r from restaurant_table_calls where id = p_id and organization_id = public.current_organization_id();
  if r.id is null then raise exception 'Chamada não encontrada.'; end if;
  select * into a from public.restaurant_actor(r.branch_id, 'pos_tables');
  update restaurant_table_calls set resolved_at = now(), resolved_by_name = a.profile_name
   where id = p_id and resolved_at is null;
end;
$$;

-- ---------------------------------------------------------------- permissões das funções
revoke all on function public.save_restaurant_settings(uuid, text) from public, anon;
grant execute on function public.save_restaurant_settings(uuid, text) to authenticated;
revoke all on function public.reset_table_qr(uuid) from public, anon;
grant execute on function public.reset_table_qr(uuid) to authenticated;
revoke all on function public.accept_online_order(uuid) from public, anon;
grant execute on function public.accept_online_order(uuid) to authenticated;
revoke all on function public.reject_online_order(uuid, text) from public, anon;
grant execute on function public.reject_online_order(uuid, text) to authenticated;
revoke all on function public.resolve_table_call(uuid) from public, anon;
grant execute on function public.resolve_table_call(uuid) to authenticated;

revoke all on function public.public_menu(uuid, uuid, uuid) from public;
grant execute on function public.public_menu(uuid, uuid, uuid) to anon, authenticated;
revoke all on function public.public_place_order(uuid, text, jsonb) from public;
grant execute on function public.public_place_order(uuid, text, jsonb) to anon, authenticated;
revoke all on function public.public_online_orders(uuid[]) from public;
grant execute on function public.public_online_orders(uuid[]) to anon, authenticated;
revoke all on function public.public_call_waiter(uuid, text) from public;
grant execute on function public.public_call_waiter(uuid, text) to anon, authenticated;

notify pgrst, 'reload schema';
