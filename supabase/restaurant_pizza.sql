-- Pizzaria: tamanhos, bordas, sabores com preço por tamanho e pizza de vários sabores (1/2, 1/3, 1/4).
-- - pizza_sizes: Broto, Média, Grande... com fatias, máximo de sabores e fator da ficha técnica
--   (a ficha do sabor é cadastrada no tamanho de fator 1; Média 0,7 = 70% dos ingredientes);
-- - pizza_crusts: bordas com preço por tamanho ({size_id: preço}); sem preço no tamanho = não serve nele;
-- - products.pizza_prices: o produto é um SABOR de pizza quando tem preço em algum tamanho ({size_id: preço});
-- - save_pizza_config: dono/gerente salva tamanhos e bordas;
-- - add_table_order_pizzas: lança pizzas na comanda. Preço SEMPRE pela média dos sabores no tamanho + borda,
--   calculado aqui (nunca vem da tela). Vale para mesa, balcão, retirada e delivery.
-- - Sabor de pizza não entra sozinho como item comum (gatilho em table_order_items).
-- Rodar depois de restaurant_reservation_hold.sql. Idempotente.

-- ---------------------------------------------------------------- tamanhos
create table if not exists public.pizza_sizes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 30),
  slices integer not null default 8 check (slices between 1 and 32),
  max_flavors integer not null default 2 check (max_flavors between 1 and 4),
  recipe_factor numeric(6,3) not null default 1 check (recipe_factor > 0 and recipe_factor <= 5),
  sort integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pizza_sizes_org_idx on public.pizza_sizes(organization_id, sort);

-- ---------------------------------------------------------------- bordas
create table if not exists public.pizza_crusts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 40),
  prices jsonb not null default '{}'::jsonb check (jsonb_typeof(prices) = 'object'),
  sort integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pizza_crusts_org_idx on public.pizza_crusts(organization_id, sort);

alter table public.pizza_sizes enable row level security;
alter table public.pizza_crusts enable row level security;
drop policy if exists pizza_sizes_read on public.pizza_sizes;
create policy pizza_sizes_read on public.pizza_sizes for select to authenticated
using (organization_id = public.current_organization_id());
drop policy if exists pizza_crusts_read on public.pizza_crusts;
create policy pizza_crusts_read on public.pizza_crusts for select to authenticated
using (organization_id = public.current_organization_id());
grant select on public.pizza_sizes, public.pizza_crusts to authenticated;

-- ---------------------------------------------------------------- sabores (preço por tamanho no produto)
alter table public.products add column if not exists pizza_prices jsonb;

create or replace function public.pizza_prices_valid(p jsonb)
returns boolean language sql immutable
as $$
  select p is null
      or (jsonb_typeof(p) = 'object'
          and (select count(*) from jsonb_each(p)) <= 10
          and not exists (
            select 1 from jsonb_each(p) e
             where jsonb_typeof(e.value) <> 'number' or (e.value)::text::numeric <= 0 or (e.value)::text::numeric > 9999
          ));
$$;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'products_pizza_prices_check') then
    alter table public.products add constraint products_pizza_prices_check check (public.pizza_prices_valid(pizza_prices));
  end if;
end;
$$;

-- Item da comanda guarda o que foi montado (tamanho, sabores e borda) para a cozinha e a ficha técnica.
alter table public.table_order_items add column if not exists pizza jsonb;

-- ---------------------------------------------------------------- salvar tamanhos e bordas
-- p_sizes:  [{id?, name, slices, max_flavors, recipe_factor}]  (na ordem da tela)
-- p_crusts: [{id?, name, prices: {size_ref: preço}}]  size_ref = id do tamanho ou "new:<posição>" para tamanho novo
-- Tamanho/borda que saiu da lista fica inativo (pedidos antigos continuam com o nome).
create or replace function public.save_pizza_config(p_sizes jsonb, p_crusts jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_org uuid := public.current_organization_id();
        v_size jsonb; v_crust jsonb; v_id uuid; v_pos int := 0; v_keep uuid[] := '{}';
        v_map jsonb := '{}'::jsonb; v_prices jsonb; v_entry record; v_ref text;
begin
  if v_org is null or not public.has_permission('pos_products') then raise exception 'Sem permissão para alterar o cardápio.'; end if;
  if jsonb_typeof(p_sizes) <> 'array' or jsonb_typeof(p_crusts) <> 'array' then raise exception 'Configuração inválida.'; end if;
  if jsonb_array_length(p_sizes) > 8 then raise exception 'No máximo 8 tamanhos.'; end if;
  if jsonb_array_length(p_crusts) > 20 then raise exception 'No máximo 20 bordas.'; end if;

  for v_size in select * from jsonb_array_elements(p_sizes) loop
    if nullif(btrim(v_size->>'name'), '') is null then raise exception 'Dê um nome para cada tamanho.'; end if;
    v_id := nullif(v_size->>'id', '')::uuid;
    if v_id is not null and not exists (select 1 from pizza_sizes where id = v_id and organization_id = v_org) then
      v_id := null;
    end if;
    if v_id is null then
      insert into pizza_sizes (organization_id, name, slices, max_flavors, recipe_factor, sort)
      values (v_org, left(btrim(v_size->>'name'), 30), coalesce((v_size->>'slices')::int, 8),
              coalesce((v_size->>'max_flavors')::int, 2), coalesce((v_size->>'recipe_factor')::numeric, 1), v_pos)
      returning id into v_id;
    else
      update pizza_sizes set name = left(btrim(v_size->>'name'), 30), slices = coalesce((v_size->>'slices')::int, 8),
             max_flavors = coalesce((v_size->>'max_flavors')::int, 2),
             recipe_factor = coalesce((v_size->>'recipe_factor')::numeric, 1), sort = v_pos, active = true, updated_at = now()
       where id = v_id;
    end if;
    v_map := v_map || jsonb_build_object('new:' || v_pos, v_id::text, v_id::text, v_id::text);
    v_keep := v_keep || v_id;
    v_pos := v_pos + 1;
  end loop;
  update pizza_sizes set active = false, updated_at = now()
   where organization_id = v_org and active and not (id = any(v_keep));

  v_pos := 0; v_keep := '{}';
  for v_crust in select * from jsonb_array_elements(p_crusts) loop
    if nullif(btrim(v_crust->>'name'), '') is null then raise exception 'Dê um nome para cada borda.'; end if;
    v_prices := '{}'::jsonb;
    for v_entry in select key, value from jsonb_each(coalesce(v_crust->'prices', '{}'::jsonb)) loop
      v_ref := v_map->>v_entry.key;
      if v_ref is not null and jsonb_typeof(v_entry.value) = 'number' then
        if (v_entry.value)::text::numeric < 0 or (v_entry.value)::text::numeric > 999 then
          raise exception 'Preço de borda inválido.';
        end if;
        v_prices := v_prices || jsonb_build_object(v_ref, (v_entry.value)::text::numeric);
      end if;
    end loop;
    v_id := nullif(v_crust->>'id', '')::uuid;
    if v_id is not null and not exists (select 1 from pizza_crusts where id = v_id and organization_id = v_org) then
      v_id := null;
    end if;
    if v_id is null then
      insert into pizza_crusts (organization_id, name, prices, sort)
      values (v_org, left(btrim(v_crust->>'name'), 40), v_prices, v_pos) returning id into v_id;
    else
      update pizza_crusts set name = left(btrim(v_crust->>'name'), 40), prices = v_prices, sort = v_pos,
             active = true, updated_at = now()
       where id = v_id;
    end if;
    v_keep := v_keep || v_id;
    v_pos := v_pos + 1;
  end loop;
  update pizza_crusts set active = false, updated_at = now()
   where organization_id = v_org and active and not (id = any(v_keep));
end;
$$;
revoke all on function public.save_pizza_config(jsonb, jsonb) from public, anon;
grant execute on function public.save_pizza_config(jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------- nome da pizza
-- "Pizza Grande ½ Calabresa ½ Marguerita" / "Pizza Média Calabresa"
create or replace function public.pizza_display_name(p_size text, p_flavors text[])
returns text language sql immutable
as $$
  select 'Pizza ' || p_size || ' ' ||
         case when cardinality(p_flavors) = 1 then p_flavors[1]
              else (select string_agg(case cardinality(p_flavors) when 2 then '½ ' when 3 then '⅓ ' else '¼ ' end || f.name, ' ' order by f.pos)
                      from unnest(p_flavors) with ordinality as f(name, pos))
         end;
$$;

-- ---------------------------------------------------------------- lançar pizzas na comanda
-- p_pizzas: [{size_id, flavors: [product_id, ...], crust_id?, quantity, notes?}]
create or replace function public.add_table_order_pizzas(p_order uuid, p_pizzas jsonb)
returns integer
language plpgsql security definer set search_path = public
as $$
declare o record; v_pizza jsonb; s record; v_qty int; v_count int := 0;
        v_crust_id uuid; v_crust_name text; v_crust_price numeric;
        v_flavor_ids uuid[]; v_names text[]; v_flavors jsonb; v_sum numeric; v_n int; f record;
        v_price numeric; v_options jsonb; v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select * into o from public.table_order_for_update(p_order);
  if o.status not in ('open', 'bill_requested') then raise exception 'Esta comanda já foi encerrada.'; end if;
  if jsonb_typeof(p_pizzas) <> 'array' or jsonb_array_length(p_pizzas) = 0 then raise exception 'Nenhuma pizza informada.'; end if;
  if jsonb_array_length(p_pizzas) > 30 then raise exception 'Muitas pizzas de uma vez.'; end if;

  for v_pizza in select * from jsonb_array_elements(p_pizzas) loop
    begin
      v_qty := (v_pizza->>'quantity')::int;
    exception when others then
      raise exception 'Quantidade inválida.';
    end;
    if v_qty is null or v_qty < 1 or v_qty > 99 then raise exception 'Quantidade inválida.'; end if;

    select * into s from pizza_sizes
     where id = nullif(v_pizza->>'size_id', '')::uuid and organization_id = o.org_id and active;
    if s.id is null then raise exception 'Tamanho de pizza não encontrado. Atualize a tela.'; end if;

    if jsonb_typeof(v_pizza->'flavors') <> 'array' then raise exception 'Escolha os sabores da pizza.'; end if;
    select coalesce(array_agg(x::uuid), '{}') into v_flavor_ids from jsonb_array_elements_text(v_pizza->'flavors') x;
    v_n := cardinality(v_flavor_ids);
    if v_n = 0 then raise exception 'Escolha pelo menos um sabor.'; end if;
    if v_n > s.max_flavors then
      raise exception 'A pizza % aceita até % sabor(es).', s.name, s.max_flavors;
    end if;

    -- Sabores na ordem escolhida (pode repetir: ½ Calabresa ½ Calabresa não faz sentido, mas não quebra).
    v_sum := 0; v_names := '{}'; v_flavors := '[]'::jsonb;
    for i in 1..v_n loop
      select pr.id, pr.name, (pr.pizza_prices->>s.id::text)::numeric as price, pr.sold_out_on into f
        from products pr
       where pr.id = v_flavor_ids[i] and pr.organization_id = o.org_id and pr.active and pr.menu_item is not false
         and (pr.branch_id is null or pr.branch_id = o.branch_id);
      if f.id is null then raise exception 'Sabor não encontrado ou fora do cardápio. Atualize a tela.'; end if;
      if f.price is null then raise exception '% não é servida no tamanho %.', f.name, s.name; end if;
      if f.sold_out_on is not distinct from v_today then raise exception '% está esgotada hoje.', f.name; end if;
      v_sum := v_sum + f.price;
      v_names := v_names || f.name;
      v_flavors := v_flavors || jsonb_build_array(jsonb_build_object('id', f.id, 'name', f.name, 'fraction', round(1.0 / v_n, 4)));
    end loop;

    -- Preço: média dos sabores no tamanho (sempre) + borda no tamanho.
    v_price := round(v_sum / v_n, 2);
    v_options := '[]'::jsonb;
    v_crust_id := null; v_crust_name := null; v_crust_price := null;
    if nullif(v_pizza->>'crust_id', '') is not null then
      select id, name, (prices->>s.id::text)::numeric into v_crust_id, v_crust_name, v_crust_price from pizza_crusts
       where id = (v_pizza->>'crust_id')::uuid and organization_id = o.org_id and active;
      if v_crust_id is null then raise exception 'Borda não encontrada. Atualize a tela.'; end if;
      if v_crust_price is null then raise exception 'A borda % não é servida no tamanho %.', v_crust_name, s.name; end if;
      v_price := v_price + v_crust_price;
      v_options := jsonb_build_array(jsonb_build_object('group', 'Borda', 'name', v_crust_name, 'price', v_crust_price));
    end if;

    insert into table_order_items (organization_id, branch_id, order_id, product_id, variant_id, product_name,
                                   quantity, unit_price, notes, station, added_by, added_by_name, options, pizza)
    values (o.org_id, o.branch_id, o.order_id, null, null, public.pizza_display_name(s.name, v_names),
            v_qty, v_price, nullif(left(btrim(v_pizza->>'notes'), 200), ''),
            coalesce((select prep_station from products where id = v_flavor_ids[1]), 'kitchen'),
            o.profile_id, o.profile_name, v_options,
            jsonb_build_object('size_id', s.id, 'size', s.name, 'slices', s.slices, 'recipe_factor', s.recipe_factor,
                               'flavors', v_flavors, 'crust_id', v_crust_id, 'crust', v_crust_name));
    v_count := v_count + 1;
  end loop;

  update table_orders set status = 'open', updated_at = now() where id = o.order_id;
  return v_count;
end;
$$;
revoke all on function public.add_table_order_pizzas(uuid, jsonb) from public, anon;
grant execute on function public.add_table_order_pizzas(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------- sabor não entra como item comum
-- Sem o tamanho e a divisão o preço ficaria errado: o sabor só entra pela montagem da pizza.
create or replace function public.table_items_pizza_guard()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.pizza is null and new.product_id is not null
     and exists (select 1 from products where id = new.product_id and pizza_prices is not null and pizza_prices <> '{}'::jsonb) then
    raise exception 'Pizza precisa de tamanho e sabores: use "Montar pizza".';
  end if;
  return new;
end;
$$;

drop trigger if exists table_items_pizza_guard on public.table_order_items;
create trigger table_items_pizza_guard
before insert on public.table_order_items
for each row execute function public.table_items_pizza_guard();

-- Pedido pelo celular com sabor de pizza solto: recusa já no envio (a montagem pelo celular vem depois).
create or replace function public.online_orders_pizza_guard()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if exists (
    select 1 from jsonb_array_elements(case when jsonb_typeof(new.items) = 'array' then new.items else '[]'::jsonb end) i
      join products p on p.id = nullif(i->>'product_id', '')::uuid
     where p.pizza_prices is not null and p.pizza_prices <> '{}'::jsonb
  ) then
    raise exception 'Pizzas ainda não podem ser pedidas pelo celular. Peça ao garçom.';
  end if;
  return new;
end;
$$;

drop trigger if exists online_orders_pizza_guard on public.restaurant_online_orders;
create trigger online_orders_pizza_guard
before insert on public.restaurant_online_orders
for each row execute function public.online_orders_pizza_guard();

notify pgrst, 'reload schema';
