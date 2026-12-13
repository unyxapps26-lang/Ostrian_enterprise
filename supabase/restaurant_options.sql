-- Restaurante: adicionais e opções do cardápio (2026-12-12).
--
-- Cada produto pode ter grupos de opções em products.option_groups, por exemplo:
--   [{"id":"g1","name":"Ponto da carne","min":1,"max":1,
--     "options":[{"id":"o1","name":"Mal passado","price":0},{"id":"o2","name":"Ao ponto","price":0}]},
--    {"id":"g2","name":"Adicionais","min":0,"max":3,
--     "options":[{"id":"o3","name":"Bacon","price":4},{"id":"o4","name":"Ovo","price":2.5}]}]
-- O garçom escolhe pelos ids; o banco confere mínimo/máximo de cada grupo e soma o preço das
-- opções ao preço do item (nunca vem preço da tela). A escolha fica gravada no item
-- (table_order_items.options) para a cozinha ver e vai no nome do item da venda.

-- ---------------------------------------------------------------- produtos: grupos de opções
create or replace function public.product_option_groups_valid(p jsonb)
returns boolean language plpgsql immutable
as $$
declare g jsonb; o jsonb; v_min int; v_max int; v_ids text[] := '{}'; v_n int;
begin
  if p is null then return true; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 15 then return false; end if;
  for g in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(g) <> 'object' then return false; end if;
    if length(btrim(coalesce(g->>'id', ''))) = 0 or length(btrim(coalesce(g->>'name', ''))) not between 1 and 40 then
      return false;
    end if;
    if (g->>'id') = any(v_ids) then return false; end if;
    v_ids := v_ids || (g->>'id');
    if jsonb_typeof(g->'min') <> 'number' or jsonb_typeof(g->'max') <> 'number' then return false; end if;
    v_min := (g->>'min')::numeric; v_max := (g->>'max')::numeric;
    if jsonb_typeof(g->'options') <> 'array' then return false; end if;
    v_n := jsonb_array_length(g->'options');
    if v_n not between 1 and 30 then return false; end if;
    if v_min < 0 or v_max < 1 or v_min > v_max or v_max > v_n then return false; end if;
    for o in select * from jsonb_array_elements(g->'options') loop
      if jsonb_typeof(o) <> 'object' then return false; end if;
      if length(btrim(coalesce(o->>'id', ''))) = 0 or length(btrim(coalesce(o->>'name', ''))) not between 1 and 40 then
        return false;
      end if;
      if (o->>'id') = any(v_ids) then return false; end if;
      v_ids := v_ids || (o->>'id');
      if jsonb_typeof(o->'price') <> 'number' or (o->>'price')::numeric < 0 or (o->>'price')::numeric > 9999 then
        return false;
      end if;
    end loop;
  end loop;
  return true;
exception when others then
  return false;
end;
$$;

alter table public.products add column if not exists option_groups jsonb not null default '[]'::jsonb;
alter table public.products drop constraint if exists products_option_groups_check;
alter table public.products add constraint products_option_groups_check
  check (public.product_option_groups_valid(option_groups));
comment on column public.products.option_groups is
  'Grupos de opções do cardápio (ponto da carne, tamanho, adicionais): [{id,name,min,max,options:[{id,name,price}]}].';

-- Restaurante: insumo (ingrediente das fichas técnicas) não aparece no cardápio nem entra em comanda.
alter table public.products add column if not exists menu_item boolean not null default true;
comment on column public.products.menu_item is
  'Vai para o cardápio/comanda. Falso = insumo (ingrediente comprado e consumido pelas fichas técnicas).';

-- ---------------------------------------------------------------- itens: opções escolhidas
alter table public.table_order_items add column if not exists options jsonb not null default '[]'::jsonb;
comment on column public.table_order_items.options is
  'Opções escolhidas: [{group, name, price}], na ordem do cadastro. O preço já está somado em unit_price.';

-- Nome do item com as opções, como vai na venda e na impressão: "X-Burguer (Ao ponto, Bacon)".
create or replace function public.table_item_display_name(p_name text, p_options jsonb)
returns text language sql immutable
as $$
  select p_name || coalesce(
    ' (' || (select string_agg(o->>'name', ', ' order by n) from jsonb_array_elements(p_options) with ordinality as x(o, n)) || ')',
    '');
$$;

-- Itens: [{product_id, variant_id?, quantity, notes?, options?: [ids]}]. Preço vem do cadastro.
create or replace function public.add_table_order_items(p_order uuid, p_items jsonb)
returns integer
language plpgsql security definer set search_path = public
as $$
declare o record; v_item jsonb; p record; v_qty numeric; v_count integer := 0;
        v_var_id uuid; v_var_name text; v_var_price numeric;
        v_chosen text[]; v_known text[]; v_group jsonb; v_opt jsonb; v_in_group int;
        v_options jsonb; v_extra numeric;
begin
  select * into o from public.table_order_for_update(p_order);
  if o.status not in ('open', 'bill_requested') then raise exception 'Esta comanda já foi encerrada.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Nenhum item informado.'; end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'Muitos itens de uma vez.'; end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := nullif(v_item->>'quantity', '')::numeric;
    if v_qty is null or v_qty <= 0 or v_qty > 999 then raise exception 'Quantidade inválida.'; end if;
    select pr.id, pr.name, pr.price, pr.allow_fractional_quantity, pr.option_groups into p from products pr
     where pr.id = nullif(v_item->>'product_id', '')::uuid and pr.organization_id = o.org_id and pr.active
       and pr.menu_item
       and (pr.branch_id is null or pr.branch_id = o.branch_id);
    if p.id is null then raise exception 'Produto não encontrado, inativo ou fora do cardápio.'; end if;
    if not p.allow_fractional_quantity and v_qty <> trunc(v_qty) then
      raise exception 'O produto % só aceita quantidade inteira.', p.name;
    end if;
    v_var_id := null; v_var_name := null; v_var_price := null;
    if nullif(v_item->>'variant_id', '') is not null then
      select v.id, v.name, v.price into v_var_id, v_var_name, v_var_price from product_variants v
       where v.id = (v_item->>'variant_id')::uuid and v.product_id = p.id and v.active;
      if v_var_id is null then raise exception 'Variação não encontrada para %.', p.name; end if;
    end if;

    -- Opções: cada id precisa existir no cadastro e cada grupo respeitar mínimo e máximo.
    if v_item ? 'options' and jsonb_typeof(v_item->'options') not in ('array', 'null') then
      raise exception 'Opções inválidas para %.', p.name;
    end if;
    select coalesce(array_agg(distinct x), '{}') into v_chosen
      from jsonb_array_elements_text(case when jsonb_typeof(v_item->'options') = 'array' then v_item->'options' else '[]'::jsonb end) x;
    select coalesce(array_agg(op->>'id'), '{}') into v_known
      from jsonb_array_elements(coalesce(p.option_groups, '[]'::jsonb)) g, jsonb_array_elements(g->'options') op;
    if exists (select 1 from unnest(v_chosen) c where c <> all(v_known)) then
      raise exception 'Opção que não existe mais no cardápio de %. Atualize a tela.', p.name;
    end if;
    v_options := '[]'::jsonb; v_extra := 0;
    for v_group in select * from jsonb_array_elements(coalesce(p.option_groups, '[]'::jsonb)) loop
      v_in_group := 0;
      for v_opt in select * from jsonb_array_elements(v_group->'options') loop
        if (v_opt->>'id') = any(v_chosen) then
          v_in_group := v_in_group + 1;
          v_extra := v_extra + (v_opt->>'price')::numeric;
          v_options := v_options || jsonb_build_array(jsonb_build_object(
            'group', v_group->>'name', 'name', v_opt->>'name', 'price', (v_opt->>'price')::numeric));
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

    insert into table_order_items (organization_id, branch_id, order_id, product_id, variant_id, product_name,
                                   quantity, unit_price, notes, station, added_by, added_by_name, options)
    values (o.org_id, o.branch_id, o.order_id, p.id, v_var_id,
            case when v_var_id is null then p.name else p.name || ' - ' || v_var_name end,
            v_qty, coalesce(v_var_price, p.price) + v_extra, nullif(left(btrim(v_item->>'notes'), 200), ''),
            public.restaurant_item_station(p.id), o.profile_id, o.profile_name, v_options);
    v_count := v_count + 1;
  end loop;

  update table_orders set status = 'open', updated_at = now() where id = o.order_id;
  return v_count;
end;
$$;

-- Fechar a conta: igual à versão de restaurant_tables.sql, com as opções no nome do item da venda.
create or replace function public.close_table_order(
  p_order uuid,
  p_session_id uuid,
  p_operator_employee_id uuid,
  p_operator_password text,
  p_payments jsonb,
  p_service_fee_pct numeric default 10,
  p_discount_amount numeric default 0,
  p_manager_authorization text default null
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  o record; t record; v_items jsonb; v_subtotal numeric; v_fee numeric; v_total numeric;
  v_paid numeric := 0; v_pay jsonb; v_sale uuid; v_session_branch uuid; v_post uuid;
begin
  select * into o from public.table_order_for_update(p_order);
  if o.status not in ('open', 'bill_requested') then raise exception 'Esta comanda já foi encerrada.'; end if;
  select label, customer_name into t from table_orders where id = p_order;

  select branch_id, post_id into v_session_branch, v_post from cash_sessions
   where id = p_session_id and organization_id = o.org_id and status = 'open';
  if v_session_branch is null then raise exception 'Abra o caixa antes de fechar a conta.'; end if;
  if v_session_branch <> o.branch_id then raise exception 'O caixa escolhido é de outra filial.'; end if;

  if p_service_fee_pct is null or p_service_fee_pct < 0 or p_service_fee_pct > 20 then
    raise exception 'Taxa de serviço deve ficar entre 0%% e 20%%.';
  end if;

  select coalesce(sum(round(quantity * unit_price, 2)), 0),
         coalesce(jsonb_agg(jsonb_build_object(
           'product_id', product_id, 'variant_id', variant_id,
           'product_name', public.table_item_display_name(product_name, options),
           'quantity', quantity, 'unit_price', unit_price, 'discount_amount', 0,
           'total_amount', round(quantity * unit_price, 2)) order by created_at), '[]'::jsonb)
    into v_subtotal, v_items
    from table_order_items where order_id = p_order and status <> 'cancelled';
  if jsonb_array_length(v_items) = 0 then raise exception 'A comanda não tem itens para cobrar.'; end if;

  v_fee := round(v_subtotal * p_service_fee_pct / 100, 2);
  if v_fee > 0 then
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'product_id', null, 'variant_id', null,
      'product_name', 'Taxa de serviço (' || replace(rtrim(rtrim(to_char(p_service_fee_pct, 'FM990.00'), '0'), '.'), '.', ',') || '%)',
      'quantity', 1, 'unit_price', v_fee, 'discount_amount', 0, 'total_amount', v_fee));
  end if;

  if coalesce(p_discount_amount, 0) < 0 or coalesce(p_discount_amount, 0) > v_subtotal + v_fee then
    raise exception 'Desconto inválido.';
  end if;
  v_total := v_subtotal + v_fee - coalesce(p_discount_amount, 0);

  for v_pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    v_paid := v_paid + coalesce((v_pay->>'amount')::numeric, 0) - coalesce((v_pay->>'change_amount')::numeric, 0);
  end loop;
  if abs(v_paid - v_total) > 0.009 then
    raise exception 'Os pagamentos (R$ %) não fecham com o total da conta (R$ %).',
      replace(to_char(v_paid, 'FM999999990.00'), '.', ','), replace(to_char(v_total, 'FM999999990.00'), '.', ',');
  end if;

  v_sale := public.pos_complete_sale(
    p_branch_id => o.branch_id, p_session_id => p_session_id, p_post_id => v_post,
    p_items => v_items, p_payments => p_payments,
    p_operator_employee_id => p_operator_employee_id, p_operator_password => p_operator_password,
    p_customer_id => null, p_customer_name => coalesce(t.customer_name, t.label),
    p_sale_mode => 'restaurant', p_manager_authorization => p_manager_authorization,
    p_discount_amount => coalesce(p_discount_amount, 0), p_notes => t.label);

  update table_orders set status = 'closed', closed_at = now(), sale_id = v_sale,
         service_fee_pct = p_service_fee_pct, updated_at = now()
   where id = p_order;
  -- O que ainda estava na cozinha sai da tela. ready_at fica vazio: não entra no tempo de preparo.
  update table_order_items set status = 'delivered', delivered_at = coalesce(delivered_at, now())
   where order_id = p_order and status in ('pending', 'preparing', 'ready');
  return v_sale;
end;
$$;

revoke all on function public.add_table_order_items(uuid, jsonb) from public, anon;
grant execute on function public.add_table_order_items(uuid, jsonb) to authenticated;
revoke all on function public.close_table_order(uuid, uuid, uuid, text, jsonb, numeric, numeric, text) from public, anon;
grant execute on function public.close_table_order(uuid, uuid, uuid, text, jsonb, numeric, numeric, text) to authenticated;

notify pgrst, 'reload schema';
