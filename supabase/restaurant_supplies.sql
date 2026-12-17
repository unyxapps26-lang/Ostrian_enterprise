-- Insumos e preparos (Fase 3 do Cardápio).
-- - Preparo: insumo feito na casa com ficha própria (massa, molho, caldo). Pode ser ingrediente de pratos.
--   Só um nível: um preparo não usa outro preparo. Prato do cardápio continua sem poder ser ingrediente.
-- - produce_preparation: "Produzir lote" — baixa os ingredientes do preparo e soma o que foi produzido no estoque dele.
-- - Venda de prato com ficha: estoque pode ficar negativo (igual ao resto do sistema, stock_allow_negative.sql).
-- - Pizza: ao fechar a conta, cada sabor baixa a sua fração da ficha x fator do tamanho; a borda baixa o insumo dela.
--   Venda cancelada devolve tudo (mesmo ref_type 'sale_recipe').
-- - recipe_consumption: produção de preparo conta como consumo previsto, não como perda.
-- Rodar depois de restaurant_recipe_cost.sql. Idempotente.

-- ---------------------------------------------------------------- ficha técnica aceita preparos
create or replace function public.save_recipe(
  p_product uuid,
  p_yield numeric,
  p_instructions text,
  p_items jsonb,
  p_note text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_profile uuid := public.current_profile_id();
  v_recipe public.recipes;
  v_item jsonb;
  v_ingredient uuid;
  v_qty numeric;
  v_waste numeric;
  v_seen uuid[] := '{}';
  v_sort integer := 0;
  v_snapshot jsonb;
  v_name text;
  v_is_prep boolean;
begin
  if v_org is null or not public.has_permission('pos_products') then
    raise exception 'Sem permissão para editar fichas técnicas.';
  end if;
  if not public.org_is_writable(v_org) or not public.has_module(v_org, 'unyx_pos') then
    raise exception 'Seu plano não permite alterar fichas técnicas agora.';
  end if;
  select menu_item is false into v_is_prep from public.products where id = p_product and organization_id = v_org;
  if v_is_prep is null then raise exception 'Prato não encontrado.'; end if;
  if p_yield is null or p_yield <= 0 then raise exception 'Informe o rendimento (quanto a receita rende).'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Inclua ao menos um ingrediente.';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_ingredient := nullif(v_item->>'ingredient_id', '')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    v_waste := coalesce((v_item->>'waste_pct')::numeric, 0);
    if v_ingredient is null then raise exception 'Escolha o ingrediente de cada linha.'; end if;
    if v_ingredient = p_product then raise exception 'O item não pode ser ingrediente dele mesmo.'; end if;
    if v_ingredient = any(v_seen) then raise exception 'Ingrediente repetido na ficha.'; end if;
    if not exists (select 1 from public.products where id = v_ingredient and organization_id = v_org) then
      raise exception 'Ingrediente não encontrado.';
    end if;
    if exists (select 1 from public.recipes where product_id = v_ingredient and active) then
      select name into v_name from public.products where id = v_ingredient;
      -- Preparo (fora do cardápio) pode entrar em prato; prato do cardápio e preparo dentro de preparo, não.
      if v_is_prep then
        raise exception '"%" é um preparo: um preparo não pode usar outro preparo.', v_name;
      end if;
      if exists (select 1 from public.products where id = v_ingredient and menu_item is not false) then
        raise exception '"%" é um prato do cardápio e não pode ser ingrediente.', v_name;
      end if;
    end if;
    if v_qty is null or v_qty <= 0 then raise exception 'A quantidade de cada ingrediente deve ser maior que zero.'; end if;
    if v_waste < 0 or v_waste > 90 then raise exception 'A perda deve ficar entre 0 e 90%%.'; end if;
    v_seen := v_seen || v_ingredient;
  end loop;

  -- Item que já é ingrediente de outra ficha só ganha ficha própria se for preparo (fora do cardápio),
  -- e um preparo usado em ficha de preparo não pode virar preparo (seriam dois níveis).
  if exists (select 1 from public.recipe_items ri join public.recipes r on r.id = ri.recipe_id
             where ri.ingredient_id = p_product and r.product_id <> p_product and r.organization_id = v_org) then
    if not v_is_prep then
      raise exception 'Este produto já é ingrediente de outra ficha técnica.';
    end if;
    if exists (select 1 from public.recipe_items ri join public.recipes r on r.id = ri.recipe_id
                 join public.products p on p.id = r.product_id
                where ri.ingredient_id = p_product and r.product_id <> p_product and p.menu_item is false) then
      raise exception 'Este insumo já é usado em outro preparo: um preparo não pode usar outro preparo.';
    end if;
  end if;

  select * into v_recipe from public.recipes where product_id = p_product and organization_id = v_org for update;
  if v_recipe.id is null then
    insert into public.recipes (organization_id, product_id, yield_portions, instructions, version, updated_by)
    values (v_org, p_product, p_yield, nullif(btrim(p_instructions), ''), 1, v_profile)
    returning * into v_recipe;
  else
    update public.recipes
       set yield_portions = p_yield, instructions = nullif(btrim(p_instructions), ''), version = version + 1,
           active = true, updated_by = v_profile, updated_at = now()
     where id = v_recipe.id
    returning * into v_recipe;
  end if;

  delete from public.recipe_items where recipe_id = v_recipe.id;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sort := v_sort + 10;
    insert into public.recipe_items (organization_id, recipe_id, ingredient_id, quantity, waste_pct, sort)
    values (v_org, v_recipe.id, (v_item->>'ingredient_id')::uuid, (v_item->>'quantity')::numeric,
            coalesce((v_item->>'waste_pct')::numeric, 0), v_sort);
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
           'ingredient_id', ri.ingredient_id, 'name', p.name, 'unit', p.unit,
           'quantity', ri.quantity, 'waste_pct', ri.waste_pct, 'unit_cost', p.cost_price) order by ri.sort), '[]'::jsonb)
    into v_snapshot
    from public.recipe_items ri join public.products p on p.id = ri.ingredient_id
   where ri.recipe_id = v_recipe.id;

  insert into public.recipe_versions (organization_id, recipe_id, version, yield_portions, instructions, items, note,
                                      changed_by, changed_by_name)
  values (v_org, v_recipe.id, v_recipe.version, v_recipe.yield_portions, v_recipe.instructions, v_snapshot,
          nullif(btrim(p_note), ''), v_profile, (select name from public.user_profiles where id = v_profile));

  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, new_value)
  values (v_org, v_profile, 'recipe_saved', 'recipes', v_recipe.id,
          jsonb_build_object('product', (select name from public.products where id = p_product),
                             'version', v_recipe.version, 'note', nullif(btrim(p_note), '')));

  return v_recipe.id;
end;
$$;
revoke all on function public.save_recipe(uuid, numeric, text, jsonb, text) from public, anon;
grant execute on function public.save_recipe(uuid, numeric, text, jsonb, text) to authenticated;

-- Custo: preparo atualiza o custo dele e, em cascata, o dos pratos que usam o preparo.
create or replace function public.products_refresh_recipe_costs()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare r uuid;
begin
  if pg_trigger_depth() > 4 then return null; end if;
  for r in select distinct ri.recipe_id from recipe_items ri where ri.ingredient_id = new.id loop
    perform public.recipe_refresh_cost(r);
  end loop;
  return null;
end;
$$;

-- ---------------------------------------------------------------- baixa de um insumo (uso interno)
create or replace function public.supply_move(
  p_org uuid, p_product uuid, p_qty numeric, p_kind text, p_reason text, p_ref_type text, p_ref_id uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_prev text := coalesce(current_setting('unyx.skip_stock_log', true), ''); v_cost numeric;
begin
  if p_qty = 0 then return; end if;
  perform set_config('unyx.skip_stock_log', '1', true);
  update public.products set stock_quantity = stock_quantity + p_qty, updated_at = now()
   where id = p_product and organization_id = p_org
  returning cost_price into v_cost;
  perform set_config('unyx.skip_stock_log', v_prev, true);
  insert into public.stock_movements
    (organization_id, product_id, warehouse_id, kind, quantity, unit_cost, reason, ref_type, ref_id)
  values (p_org, p_product, public.get_default_warehouse(p_org), p_kind, p_qty, v_cost, left(p_reason, 200), p_ref_type, p_ref_id);
end;
$$;
revoke all on function public.supply_move(uuid, uuid, numeric, text, text, text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- venda de prato com ficha (estoque pode ficar negativo)
create or replace function public.consume_recipe_on_sale()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare r record; v_qty numeric;
begin
  if new.product_id is null or coalesce(new.quantity, 0) <= 0 then return new; end if;
  if not exists (select 1 from public.recipes where product_id = new.product_id and active) then return new; end if;
  for r in
    select ri.ingredient_id, ri.quantity, ri.waste_pct, rc.yield_portions
      from public.recipes rc
      join public.recipe_items ri on ri.recipe_id = rc.id
      join public.products p on p.id = ri.ingredient_id
     where rc.product_id = new.product_id and rc.organization_id = new.organization_id and rc.active
       and coalesce(p.track_inventory, true)
  loop
    v_qty := round(new.quantity * r.quantity * (1 + r.waste_pct / 100) / r.yield_portions, 4);
    if v_qty <= 0 then continue; end if;
    perform public.supply_move(new.organization_id, r.ingredient_id, -v_qty, 'out',
      'Consumo pela ficha técnica: ' || coalesce(new.product_name, ''), 'sale_recipe', new.sale_id);
  end loop;
  return new;
end;
$$;

-- ---------------------------------------------------------------- produzir lote de preparo
-- p_quantity na unidade do preparo (ex.: 5 kg de molho). Ingredientes saem na proporção da ficha.
create or replace function public.produce_preparation(p_product uuid, p_quantity numeric, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_batch uuid := gen_random_uuid();
  v_prep record; v_recipe record; r record; v_qty numeric;
begin
  if v_org is null or not (public.has_permission('pos_products') or public.has_permission('production_orders')) then
    raise exception 'Sem permissão para registrar produção.';
  end if;
  if not public.org_is_writable(v_org) then raise exception 'Seu plano não permite registrar produção agora.'; end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 100000 then raise exception 'Informe quanto foi produzido.'; end if;
  select id, name, unit, menu_item into v_prep from products where id = p_product and organization_id = v_org;
  if v_prep.id is null then raise exception 'Preparo não encontrado.'; end if;
  if v_prep.menu_item is not false then raise exception 'Só preparos (itens fora do cardápio) são produzidos em lote.'; end if;
  select * into v_recipe from recipes where product_id = p_product and organization_id = v_org and active;
  if v_recipe.id is null then raise exception 'Monte a ficha técnica do preparo antes de produzir.'; end if;

  for r in
    select ri.ingredient_id, ri.quantity, ri.waste_pct
      from recipe_items ri join products p on p.id = ri.ingredient_id
     where ri.recipe_id = v_recipe.id and coalesce(p.track_inventory, true)
  loop
    v_qty := round(p_quantity * r.quantity * (1 + r.waste_pct / 100) / v_recipe.yield_portions, 4);
    perform public.supply_move(v_org, r.ingredient_id, -v_qty, 'out',
      'Produção de ' || v_prep.name, 'production', v_batch);
  end loop;
  perform public.supply_move(v_org, p_product, p_quantity, 'in',
    'Produzido' || coalesce(': ' || nullif(btrim(p_note), ''), ''), 'production', v_batch);

  insert into audit_logs (organization_id, user_id, action, entity_type, entity_id, new_value)
  values (v_org, public.current_profile_id(), 'preparation_produced', 'products', p_product,
          jsonb_build_object('product', v_prep.name, 'quantity', p_quantity, 'unit', v_prep.unit, 'batch', v_batch));
  return v_batch;
end;
$$;
revoke all on function public.produce_preparation(uuid, numeric, text) from public, anon;
grant execute on function public.produce_preparation(uuid, numeric, text) to authenticated;

-- ---------------------------------------------------------------- pizza: borda com insumo
alter table public.pizza_crusts add column if not exists ingredient_id uuid references public.products(id) on delete set null;
-- Quanto do insumo da borda cada tamanho gasta ({size_id: quantidade na unidade do insumo}).
alter table public.pizza_crusts add column if not exists amounts jsonb not null default '{}'::jsonb;

create or replace function public.save_pizza_config(p_sizes jsonb, p_crusts jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_org uuid := public.current_organization_id();
        v_size jsonb; v_crust jsonb; v_id uuid; v_pos int := 0; v_keep uuid[] := '{}';
        v_map jsonb := '{}'::jsonb; v_prices jsonb; v_amounts jsonb; v_entry record; v_ref text; v_ingredient uuid;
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
    v_ingredient := nullif(v_crust->>'ingredient_id', '')::uuid;
    if v_ingredient is not null and not exists (select 1 from products where id = v_ingredient and organization_id = v_org) then
      raise exception 'Insumo da borda não encontrado.';
    end if;
    v_amounts := '{}'::jsonb;
    if v_ingredient is not null then
      for v_entry in select key, value from jsonb_each(coalesce(v_crust->'amounts', '{}'::jsonb)) loop
        v_ref := v_map->>v_entry.key;
        if v_ref is not null and jsonb_typeof(v_entry.value) = 'number' and (v_entry.value)::text::numeric > 0 then
          if (v_entry.value)::text::numeric > 100 then raise exception 'Quantidade de recheio da borda inválida.'; end if;
          v_amounts := v_amounts || jsonb_build_object(v_ref, (v_entry.value)::text::numeric);
        end if;
      end loop;
    end if;
    v_id := nullif(v_crust->>'id', '')::uuid;
    if v_id is not null and not exists (select 1 from pizza_crusts where id = v_id and organization_id = v_org) then
      v_id := null;
    end if;
    if v_id is null then
      insert into pizza_crusts (organization_id, name, prices, sort, ingredient_id, amounts)
      values (v_org, left(btrim(v_crust->>'name'), 40), v_prices, v_pos, v_ingredient, v_amounts) returning id into v_id;
    else
      update pizza_crusts set name = left(btrim(v_crust->>'name'), 40), prices = v_prices, sort = v_pos,
             ingredient_id = v_ingredient, amounts = v_amounts, active = true, updated_at = now()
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

-- ---------------------------------------------------------------- pizza: baixa ao fechar a conta
-- Cada sabor: quantidade x fração x fator do tamanho x (ficha do sabor / rendimento). Borda: quantidade x insumo no tamanho.
create or replace function public.consume_pizzas_on_close()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare it record; fl jsonb; r record; v_qty numeric; v_factor numeric; v_fraction numeric; c record; v_amount numeric;
begin
  if new.status <> 'closed' or old.status = 'closed' or new.sale_id is null then return null; end if;
  for it in
    select quantity, pizza, product_name from table_order_items
     where order_id = new.id and status <> 'cancelled' and pizza is not null
  loop
    v_factor := coalesce((it.pizza->>'recipe_factor')::numeric, 1);
    for fl in select * from jsonb_array_elements(coalesce(it.pizza->'flavors', '[]'::jsonb)) loop
      v_fraction := coalesce((fl->>'fraction')::numeric, 1);
      for r in
        select ri.ingredient_id, ri.quantity, ri.waste_pct, rc.yield_portions
          from recipes rc
          join recipe_items ri on ri.recipe_id = rc.id
          join products p on p.id = ri.ingredient_id
         where rc.product_id = nullif(fl->>'id', '')::uuid and rc.organization_id = new.organization_id and rc.active
           and coalesce(p.track_inventory, true)
      loop
        v_qty := round(it.quantity * v_fraction * v_factor * r.quantity * (1 + r.waste_pct / 100) / r.yield_portions, 4);
        if v_qty > 0 then
          perform public.supply_move(new.organization_id, r.ingredient_id, -v_qty, 'out',
            'Consumo pela ficha técnica: ' || coalesce(it.product_name, 'pizza'), 'sale_recipe', new.sale_id);
        end if;
      end loop;
    end loop;
    if nullif(it.pizza->>'crust_id', '') is not null then
      select pc.ingredient_id, (pc.amounts->>(it.pizza->>'size_id'))::numeric as amount into c
        from pizza_crusts pc join products p on p.id = pc.ingredient_id
       where pc.id = (it.pizza->>'crust_id')::uuid and coalesce(p.track_inventory, true);
      v_amount := round(coalesce(c.amount, 0) * it.quantity, 4);
      if c.ingredient_id is not null and v_amount > 0 then
        perform public.supply_move(new.organization_id, c.ingredient_id, -v_amount, 'out',
          'Borda: ' || coalesce(it.pizza->>'crust', ''), 'sale_recipe', new.sale_id);
      end if;
    end if;
  end loop;
  return null;
end;
$$;

drop trigger if exists consume_pizzas_on_close on public.table_orders;
create trigger consume_pizzas_on_close
after update of status on public.table_orders
for each row execute function public.consume_pizzas_on_close();

-- ---------------------------------------------------------------- previsto x real: produção não é perda
create or replace function public.recipe_consumption(p_from date, p_to date)
returns table (
  product_id uuid,
  product_name text,
  unit text,
  unit_cost numeric,
  planned numeric,
  losses numeric,
  inventory_gap numeric,
  actual numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  with ingredients as (
    select distinct ri.ingredient_id as id
      from public.recipe_items ri
     where ri.organization_id = public.current_organization_id()
  ),
  moves as (
    select m.product_id,
           sum(-m.quantity) filter (where m.ref_type in ('sale_recipe', 'production') and m.kind = 'out') as planned_raw,
           sum(-m.quantity) filter (where m.ref_type = 'sale_recipe_cancel') as cancelled,
           sum(-m.quantity) filter (where m.kind = 'out' and m.ref_type is distinct from 'sale_recipe'
                                    and m.ref_type is distinct from 'production') as losses,
           sum(-m.quantity) filter (where m.kind in ('adjust', 'inventory')) as gap
      from public.stock_movements m
      join ingredients i on i.id = m.product_id
     where m.organization_id = public.current_organization_id()
       and m.created_at >= p_from::timestamptz
       and m.created_at < (p_to + 1)::timestamptz
     group by m.product_id
  )
  select p.id, p.name, p.unit, p.cost_price,
         round(coalesce(mv.planned_raw, 0) + coalesce(mv.cancelled, 0), 4) as planned,
         round(coalesce(mv.losses, 0), 4) as losses,
         round(coalesce(mv.gap, 0), 4) as inventory_gap,
         round(coalesce(mv.planned_raw, 0) + coalesce(mv.cancelled, 0) + coalesce(mv.losses, 0)
               + greatest(coalesce(mv.gap, 0), 0), 4) as actual
    from ingredients i
    join public.products p on p.id = i.id
    left join moves mv on mv.product_id = i.id
   order by p.name;
$$;
grant execute on function public.recipe_consumption(date, date) to authenticated;

notify pgrst, 'reload schema';
