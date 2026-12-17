-- Pizza pelo celular + custo com 4 casas.
-- - products.cost_price passa a ter 4 casas decimais (insumo em grama/ml: R$ 0,0450/g não vira R$ 0,00);
--   o custo do prato pela ficha também guarda 4 casas.
-- - public_menu devolve os tamanhos, as bordas e o preço de cada sabor por tamanho;
-- - public_place_order aceita pizza montada pelo cliente: {pizza: {size_id, flavors: [ids], crust_id}, quantity, notes}.
--   Preço sempre calculado aqui: média dos sabores no tamanho + borda (igual à comanda).
-- - accept_online_order: ao aceitar, as pizzas entram na comanda por add_table_order_pizzas (mesmo caminho do garçom).
-- Rodar depois de restaurant_option_supplies.sql. Idempotente.

-- ---------------------------------------------------------------- custo com 4 casas
-- Gatilhos que citam cost_price (ex.: products_refresh_recipe_costs) travam a troca de tipo:
-- guarda a definição, tira, troca o tipo e recria igual.
do $$
declare t record; v_defs text[] := '{}'; d text;
begin
  if (select numeric_scale from information_schema.columns
       where table_schema = 'public' and table_name = 'products' and column_name = 'cost_price') < 4 then
    for t in
      select tg.tgname, pg_get_triggerdef(tg.oid) as def
        from pg_trigger tg
       where tg.tgrelid = 'public.products'::regclass and not tg.tgisinternal
         and pg_get_triggerdef(tg.oid) ilike '%cost_price%'
    loop
      v_defs := v_defs || t.def;
      execute format('drop trigger %I on public.products', t.tgname);
    end loop;
    alter table public.products alter column cost_price type numeric(14,4);
    foreach d in array v_defs loop
      execute d;
    end loop;
  end if;
end;
$$;

create or replace function public.recipe_refresh_cost(p_recipe uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update products p
     set cost_price = c.cost, updated_at = now()
    from (
      select rc.product_id,
             round(sum(ri.quantity * (1 + ri.waste_pct / 100) * coalesce(ip.cost_price, 0)) / rc.yield_portions, 4) as cost
        from recipes rc
        join recipe_items ri on ri.recipe_id = rc.id
        join products ip on ip.id = ri.ingredient_id
       where rc.id = p_recipe and rc.active
       group by rc.product_id, rc.yield_portions
    ) c
   where p.id = c.product_id and p.cost_price is distinct from c.cost;
$$;
revoke all on function public.recipe_refresh_cost(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- cardápio público com a pizzaria
create or replace function public.public_menu(p_org uuid, p_branch uuid default null, p_table uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_org record; v_branch_id uuid := p_branch; v_branch text; v_table text; v_mode text := 'off';
        q_org uuid; q_table uuid; q_branch uuid; v_reserved boolean := false; v_pizza jsonb;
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
  if exists (select 1 from pizza_sizes where organization_id = p_org and active) then
    v_pizza := jsonb_build_object(
      'sizes', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'slices', slices, 'max_flavors', max_flavors) order by sort)
                  from pizza_sizes where organization_id = p_org and active),
      'crusts', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'prices', prices) order by sort)
                  from pizza_crusts where organization_id = p_org and active), '[]'::jsonb));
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
    'pizza', v_pizza,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'description', p.description, 'price', p.price,
               'section', coalesce(c.name, nullif(btrim(p.category), ''), 'Outros'),
               'section_sort', coalesce(c.sort_order, 0), 'sort', p.menu_sort,
               'image_url', p.image_url, 'sold_out', p.sold_out_on is not distinct from v_today,
               'options', coalesce(p.option_groups, '[]'::jsonb),
               'pizza_prices', case when v_pizza is not null then p.pizza_prices end)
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

-- ---------------------------------------------------------------- pedido pelo celular aceita pizza montada
create or replace function public.public_place_order(p_table uuid, p_customer_name text, p_items jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare q record; v_item jsonb; p record; v_qty int; v_total_qty int := 0; v_lines jsonb := '[]'::jsonb;
        v_total numeric := 0; v_chosen text[]; v_known text[]; v_group jsonb; v_opt jsonb; v_in_group int;
        v_extra numeric; v_names text[]; v_id uuid; v_today date := (now() at time zone 'America/Sao_Paulo')::date;
        v_pz jsonb; s record; v_flavor_ids uuid[]; v_n int; v_sum numeric; v_fnames text[]; f record;
        v_crust_id uuid; v_crust_name text; v_crust_price numeric; v_price numeric;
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

    -- Pizza montada pelo cliente: tamanho, sabores (média) e borda.
    if jsonb_typeof(v_item->'pizza') = 'object' then
      v_pz := v_item->'pizza';
      select * into s from pizza_sizes
       where id = nullif(v_pz->>'size_id', '')::uuid and organization_id = q.org_id and active;
      if s.id is null then raise exception 'O tamanho da pizza mudou. Atualize a página.'; end if;
      if jsonb_typeof(v_pz->'flavors') <> 'array' then raise exception 'Escolha os sabores da pizza.'; end if;
      select coalesce(array_agg(x::uuid), '{}') into v_flavor_ids from jsonb_array_elements_text(v_pz->'flavors') x;
      v_n := cardinality(v_flavor_ids);
      if v_n = 0 then raise exception 'Escolha pelo menos um sabor.'; end if;
      if v_n > s.max_flavors then raise exception 'A pizza % aceita até % sabor(es).', s.name, s.max_flavors; end if;
      v_sum := 0; v_fnames := '{}';
      for i in 1..v_n loop
        select pr.id, pr.name, (pr.pizza_prices->>s.id::text)::numeric as price, pr.sold_out_on into f
          from products pr left join product_categories c on c.id = pr.category_id
         where pr.id = v_flavor_ids[i] and pr.organization_id = q.org_id and pr.active and pr.menu_item is not false
           and pr.show_online and coalesce(c.show_online, true)
           and (pr.branch_id is null or pr.branch_id = q.branch_id);
        if f.id is null then raise exception 'Um sabor saiu do cardápio. Atualize a página.'; end if;
        if f.price is null then raise exception '% não é feita no tamanho %.', f.name, s.name; end if;
        if f.sold_out_on is not distinct from v_today then raise exception '% está esgotada hoje.', f.name; end if;
        v_sum := v_sum + f.price;
        v_fnames := v_fnames || f.name;
      end loop;
      v_price := round(v_sum / v_n, 2);
      v_crust_id := null; v_crust_name := null; v_crust_price := null;
      if nullif(v_pz->>'crust_id', '') is not null then
        select id, name, (prices->>s.id::text)::numeric into v_crust_id, v_crust_name, v_crust_price from pizza_crusts
         where id = (v_pz->>'crust_id')::uuid and organization_id = q.org_id and active;
        if v_crust_id is null or v_crust_price is null then raise exception 'A borda escolhida mudou. Atualize a página.'; end if;
        v_price := v_price + v_crust_price;
      end if;
      v_lines := v_lines || jsonb_build_array(jsonb_build_object(
        'pizza', jsonb_build_object('size_id', s.id, 'flavors', to_jsonb(v_flavor_ids), 'crust_id', v_crust_id),
        'product_id', null, 'quantity', v_qty, 'options', '[]'::jsonb,
        'notes', nullif(left(btrim(coalesce(v_item->>'notes', '')), 140), ''),
        'name', public.pizza_display_name(s.name, v_fnames) || coalesce(' · Borda ' || v_crust_name, ''),
        'option_names', '[]'::jsonb, 'unit_price', v_price));
      v_total := v_total + v_price * v_qty;
      continue;
    end if;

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
revoke all on function public.public_place_order(uuid, text, jsonb) from public;
grant execute on function public.public_place_order(uuid, text, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------- equipe aceita: pizzas pela montagem
create or replace function public.accept_online_order(p_id uuid)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare r record; a record; v_order uuid; v_items jsonb; v_pizzas jsonb; v_ids uuid[];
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
           filter (where jsonb_typeof(x->'pizza') is distinct from 'object'),
         jsonb_agg(jsonb_build_object('size_id', x->'pizza'->>'size_id', 'flavors', x->'pizza'->'flavors',
                                      'crust_id', x->'pizza'->>'crust_id', 'quantity', x->'quantity', 'notes', x->>'notes'))
           filter (where jsonb_typeof(x->'pizza') = 'object')
    into v_items, v_pizzas
    from jsonb_array_elements(r.items) x;
  if v_items is not null then perform public.add_table_order_items(v_order, v_items); end if;
  if v_pizzas is not null then perform public.add_table_order_pizzas(v_order, v_pizzas); end if;

  select coalesce(array_agg(id), '{}') into v_ids from table_order_items where order_id = v_order and created_at = now();
  update table_order_items set added_by_name = left('Celular' || coalesce(' · ' || r.customer_name, ''), 80)
   where id = any(v_ids);
  update restaurant_online_orders set status = 'accepted', order_id = v_order, item_ids = v_ids,
         decided_at = now(), decided_by_name = a.profile_name
   where id = p_id;
  return v_order;
end;
$$;
revoke all on function public.accept_online_order(uuid) from public, anon;
grant execute on function public.accept_online_order(uuid) to authenticated;

notify pgrst, 'reload schema';
