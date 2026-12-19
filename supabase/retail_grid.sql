-- Grade de produto (tamanho × cor) para Atacado/Varejo (loja de roupa e calçado).
-- Reaproveita product_variants: cada combinação é uma variante com tamanho, cor, código, preço e estoque.
--
-- Regras:
-- - products.grid_sizes / grid_colors guardam a grade e a ordem. Produto "com grade" = alguma delas preenchida.
-- - O estoque de produto com grade é o de cada combinação; products.stock_quantity é sempre a soma
--   (relatórios, reposição e alertas continuam funcionando pelo total).
-- - Mudar o saldo do produto direto (ajuste manual, inventário, edição) é recusado: entra pela grade.
-- - Venda (pos_complete_sale já baixa a variante), devolução e recebimento de compra mexem na combinação.
-- Idempotente.

alter table public.products add column if not exists grid_sizes text[];
alter table public.products add column if not exists grid_colors text[];
alter table public.product_variants add column if not exists size text;
alter table public.product_variants add column if not exists color text;
alter table public.stock_movements add column if not exists variant_id uuid references public.product_variants(id) on delete set null;

create unique index if not exists product_variants_grid_combo
  on public.product_variants (product_id, coalesce(size, ''), coalesce(color, ''))
  where size is not null or color is not null;
create index if not exists stock_movements_variant on public.stock_movements (variant_id) where variant_id is not null;

create or replace function public.product_has_grid(p_product uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.products
    where id = p_product
      and coalesce(array_length(grid_sizes, 1), 0) + coalesce(array_length(grid_colors, 1), 0) > 0
  );
$$;

-- Produto com grade: o saldo só muda pela soma das combinações (ou por quem liga unyx.grid_sync).
create or replace function public.products_guard_grid_stock()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.stock_quantity is distinct from old.stock_quantity
     and coalesce(array_length(old.grid_sizes, 1), 0) + coalesce(array_length(old.grid_colors, 1), 0) > 0
     and coalesce(current_setting('unyx.grid_sync', true), '') <> '1' then
    raise exception 'O produto % tem grade de tamanho e cor: o estoque é de cada tamanho e cor. Lance em Produtos, no botão da grade (Estoque da grade).', old.name;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_products_guard_grid_stock on public.products;
create trigger trg_products_guard_grid_stock
before update of stock_quantity on public.products
for each row execute function public.products_guard_grid_stock();

-- Recalcula o total do produto pela soma da grade. Não grava movimentação (quem chama já gravou).
create or replace function public.grid_sync_product(p_product uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('unyx.grid_sync', '1', true);
  perform set_config('unyx.skip_stock_log', '1', true);
  update public.products p
  set stock_quantity = coalesce((select sum(v.stock_quantity) from public.product_variants v
                                 where v.product_id = p.id and (v.size is not null or v.color is not null)), 0),
      updated_at = now()
  where p.id = p_product;
  perform set_config('unyx.skip_stock_log', '0', true);
  perform set_config('unyx.grid_sync', '0', true);
end;
$$;

-- Saldo de uma combinação mudou fora de um lote (venda no PDV, edição da variante):
-- grava a movimentação com a variante e recalcula o total.
create or replace function public.product_variants_grid_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.product_variants;
  v_delta numeric;
begin
  if coalesce(current_setting('unyx.grid_batch', true), '') = '1' then
    return coalesce(new, old);
  end if;
  v_row := coalesce(new, old);
  if not public.product_has_grid(v_row.product_id) then return coalesce(new, old); end if;

  v_delta := case
    when tg_op = 'INSERT' then coalesce(new.stock_quantity, 0)
    when tg_op = 'DELETE' then -coalesce(old.stock_quantity, 0)
    else coalesce(new.stock_quantity, 0) - coalesce(old.stock_quantity, 0)
  end;
  if v_delta <> 0 then
    insert into public.stock_movements (organization_id, product_id, variant_id, warehouse_id, kind, quantity, reason)
    values (v_row.organization_id, v_row.product_id, case when tg_op = 'DELETE' then null else v_row.id end,
            public.get_default_warehouse(v_row.organization_id), 'auto', v_delta,
            'Grade ' || v_row.name || ': alteração de saldo (venda ou edição)');
  end if;
  perform public.grid_sync_product(v_row.product_id);
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_product_variants_grid_sync on public.product_variants;
create trigger trg_product_variants_grid_sync
after insert or delete or update of stock_quantity on public.product_variants
for each row execute function public.product_variants_grid_sync();

-- Interno: move o saldo de uma combinação e grava a movimentação. Quem chama recalcula o total.
create or replace function public.grid_apply_variant(
  p_variant uuid, p_kind text, p_delta numeric, p_reason text, p_ref_type text default null, p_ref_id uuid default null,
  p_unit_cost numeric default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_var public.product_variants;
begin
  if p_delta = 0 then return; end if;
  select * into v_var from public.product_variants where id = p_variant for update;
  if not found then raise exception 'Combinação da grade não encontrada.'; end if;
  perform set_config('unyx.grid_batch', '1', true);
  update public.product_variants set stock_quantity = stock_quantity + p_delta, updated_at = now() where id = p_variant;
  perform set_config('unyx.grid_batch', '0', true);
  insert into public.stock_movements
    (organization_id, product_id, variant_id, warehouse_id, kind, quantity, unit_cost, reason, ref_type, ref_id, created_by)
  values (v_var.organization_id, v_var.product_id, v_var.id, public.get_default_warehouse(v_var.organization_id),
          p_kind, p_delta, p_unit_cost, coalesce(p_reason, 'Grade') || ' · ' || v_var.name, p_ref_type, p_ref_id,
          public.current_profile_id());
end;
$$;

-- Monta ou muda a grade do produto: cria as combinações que faltam, reativa as que voltaram e
-- desativa as que saíram (o saldo delas continua contando até ser zerado).
-- Ao virar grade pela primeira vez, o saldo antigo do produto é zerado com movimentação; distribua pela grade.
create or replace function public.save_product_grid(p_product uuid, p_sizes text[], p_colors text[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_product public.products;
  v_sizes text[];
  v_colors text[];
  v_size text;
  v_color text;
  v_si integer;
  v_ci integer;
  v_name text;
  v_sku text;
  v_created integer := 0;
  v_previous numeric := 0;
  v_was_grid boolean;
begin
  if v_org is null or not public.has_permission('pos_products') then raise exception 'Sem permissão.'; end if;
  select * into v_product from public.products where id = p_product and organization_id = v_org for update;
  if not found then raise exception 'Produto não encontrado.'; end if;

  select coalesce(array_agg(distinct_v order by ord), '{}') into v_sizes
  from (select distinct on (lower(trim(s))) trim(s) as distinct_v, ord
        from unnest(coalesce(p_sizes, '{}')) with ordinality as t(s, ord)
        where nullif(trim(s), '') is not null order by lower(trim(s)), ord) x;
  select coalesce(array_agg(distinct_v order by ord), '{}') into v_colors
  from (select distinct on (lower(trim(c))) trim(c) as distinct_v, ord
        from unnest(coalesce(p_colors, '{}')) with ordinality as t(c, ord)
        where nullif(trim(c), '') is not null order by lower(trim(c)), ord) x;

  if cardinality(v_sizes) = 0 and cardinality(v_colors) = 0 then
    raise exception 'Informe ao menos um tamanho ou uma cor.';
  end if;
  if greatest(1, cardinality(v_sizes)) * greatest(1, cardinality(v_colors)) > 400 then
    raise exception 'Grade grande demais (máximo 400 combinações).';
  end if;

  v_was_grid := coalesce(array_length(v_product.grid_sizes, 1), 0) + coalesce(array_length(v_product.grid_colors, 1), 0) > 0;
  if not v_was_grid and coalesce(v_product.stock_quantity, 0) <> 0 then
    v_previous := v_product.stock_quantity;
    perform public.register_stock_movement(p_product, 'adjust', -v_previous, null, null, null, null,
      'Estoque passou para a grade (distribua por tamanho e cor)', 'product_grid', p_product);
  end if;

  update public.products set grid_sizes = v_sizes, grid_colors = v_colors, updated_at = now() where id = p_product;

  for v_si in 1 .. greatest(1, cardinality(v_sizes)) loop
    v_size := case when cardinality(v_sizes) = 0 then null else v_sizes[v_si] end;
    for v_ci in 1 .. greatest(1, cardinality(v_colors)) loop
      v_color := case when cardinality(v_colors) = 0 then null else v_colors[v_ci] end;
      v_name := concat_ws(' / ', v_size, v_color);
      if exists (select 1 from public.product_variants
                 where product_id = p_product and coalesce(size, '') = coalesce(v_size, '') and coalesce(color, '') = coalesce(v_color, '')
                   and (size is not null or color is not null)) then
        update public.product_variants
        set active = true, name = v_name, sort_order = v_si * 1000 + v_ci, updated_at = now()
        where product_id = p_product and coalesce(size, '') = coalesce(v_size, '') and coalesce(color, '') = coalesce(v_color, '')
          and (size is not null or color is not null);
      else
        v_sku := case when nullif(trim(v_product.sku), '') is null then null
                      else upper(regexp_replace(concat_ws('-', trim(v_product.sku), v_size, v_color), '\s+', '', 'g')) end;
        perform set_config('unyx.grid_batch', '1', true);
        insert into public.product_variants
          (organization_id, product_id, name, size, color, sku, price, cost_price, stock_quantity, active, sort_order)
        values (v_org, p_product, v_name, v_size, v_color, v_sku, coalesce(v_product.price, 0), v_product.cost_price, 0, true,
                v_si * 1000 + v_ci);
        perform set_config('unyx.grid_batch', '0', true);
        v_created := v_created + 1;
      end if;
    end loop;
  end loop;

  -- Combinações que saíram da grade.
  update public.product_variants
  set active = false, updated_at = now()
  where product_id = p_product and (size is not null or color is not null)
    and not ((cardinality(v_sizes) = 0 and size is null or size = any(v_sizes))
             and (cardinality(v_colors) = 0 and color is null or color = any(v_colors)));

  perform public.grid_sync_product(p_product);

  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, new_value)
  values (v_org, public.current_profile_id(), 'product_grid_saved', 'products', p_product,
          jsonb_build_object('sizes', v_sizes, 'colors', v_colors, 'created', v_created, 'previous_stock', v_previous));

  return jsonb_build_object('created', v_created, 'previous_stock', v_previous);
end;
$$;


-- Entrada, saída ou contagem pela grade. p_entries: [{variant_id, quantity}].
-- in/out: quantidade a somar/tirar; count: saldo contado (grava a diferença como ajuste).
create or replace function public.grid_stock_entry(p_product uuid, p_entries jsonb, p_mode text, p_reason text default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_entry jsonb;
  v_var public.product_variants;
  v_qty numeric;
  v_delta numeric;
  v_count integer := 0;
  v_reason text;
begin
  if v_org is null or not public.has_permission('pos_products') then raise exception 'Sem permissão para movimentar o estoque.'; end if;
  if p_mode not in ('in', 'out', 'count') then raise exception 'Tipo de lançamento inválido.'; end if;
  if not exists (select 1 from public.products where id = p_product and organization_id = v_org) then
    raise exception 'Produto não encontrado.';
  end if;
  if not public.product_has_grid(p_product) then raise exception 'Este produto não tem grade.'; end if;

  v_reason := coalesce(nullif(trim(p_reason), ''),
    case p_mode when 'in' then 'Entrada pela grade' when 'out' then 'Saída pela grade' else 'Contagem pela grade' end);

  for v_entry in select * from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) loop
    v_qty := nullif(v_entry ->> 'quantity', '')::numeric;
    if v_qty is null then continue; end if;
    select * into v_var from public.product_variants
    where id = (v_entry ->> 'variant_id')::uuid and product_id = p_product and organization_id = v_org;
    if not found then raise exception 'Combinação não pertence ao produto.'; end if;
    if p_mode <> 'count' and v_qty < 0 then raise exception 'A quantidade deve ser positiva.'; end if;

    v_delta := case p_mode when 'in' then v_qty when 'out' then -v_qty else v_qty - v_var.stock_quantity end;
    if v_delta = 0 then continue; end if;
    perform public.grid_apply_variant(v_var.id, case p_mode when 'count' then 'adjust' else p_mode end, v_delta, v_reason,
                                      'product_grid', p_product);
    v_count := v_count + 1;
  end loop;

  perform public.grid_sync_product(p_product);
  return v_count;
end;
$$;

-- Recebimento de compra: produto com grade exige a distribuição por combinação
-- (p_items[].variants = [{variant_id, quantity}], somando a quantidade recebida).
create or replace function public.receive_purchase_order(p_po uuid, p_items jsonb, p_warehouse uuid DEFAULT NULL::uuid, p_first_due date DEFAULT NULL::date, p_installments integer DEFAULT 1)
 RETURNS purchase_orders
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_org uuid := public.current_organization_id();
  v_po public.purchase_orders%rowtype;
  v_entry jsonb;
  v_item public.purchase_order_items%rowtype;
  v_qty numeric;
  v_value numeric := 0;
  v_n integer := greatest(1, coalesce(p_installments, 1));
  v_each numeric;
  v_rest numeric;
  v_supplier text;
  i integer;
  v_grid boolean;
  v_split jsonb;
  v_split_total numeric;
  v_split_qty numeric;
begin
  if v_org is null or not public.has_permission('pos_products') then raise exception 'Sem permissao.'; end if;

  select * into v_po from public.purchase_orders where id = p_po and organization_id = v_org for update;
  if not found then raise exception 'Pedido nao encontrado.'; end if;
  if v_po.status in ('received', 'cancelled') then raise exception 'Pedido ja encerrado.'; end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then raise exception 'Informe o que chegou.'; end if;

  for v_entry in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_entry ->> 'quantity')::numeric;
    if v_qty is null or v_qty <= 0 then continue; end if;

    select * into v_item from public.purchase_order_items
    where id = (v_entry ->> 'item_id')::uuid and purchase_order_id = p_po and organization_id = v_org for update;
    if not found then raise exception 'Item nao pertence ao pedido.'; end if;
    if v_item.received_quantity + v_qty > v_item.quantity then
      raise exception 'Recebimento maior que o pedido de %.', v_item.product_name;
    end if;

    v_grid := v_item.product_id is not null and public.product_has_grid(v_item.product_id);
    if v_grid then
      select coalesce(sum(nullif(s ->> 'quantity', '')::numeric), 0) into v_split_total
      from jsonb_array_elements(coalesce(v_entry -> 'variants', '[]'::jsonb)) s;
      if v_split_total <> v_qty then
        raise exception 'Distribua pela grade (tamanho e cor) as % unidades recebidas de %.', v_qty, v_item.product_name;
      end if;
      perform set_config('unyx.grid_sync', '1', true);
    end if;

    perform public.register_stock_movement(
      v_item.product_id, 'in', v_qty, p_warehouse,
      nullif(v_entry ->> 'lot_code', ''), nullif(v_entry ->> 'expires_on', '')::date,
      v_item.unit_cost, 'Entrada do pedido de compra ' || v_po.number, 'purchase_order', p_po);

    if v_grid then
      perform set_config('unyx.grid_sync', '0', true);
      perform set_config('unyx.grid_batch', '1', true);
      for v_split in select * from jsonb_array_elements(v_entry -> 'variants') loop
        v_split_qty := nullif(v_split ->> 'quantity', '')::numeric;
        if v_split_qty is null or v_split_qty = 0 then continue; end if;
        if v_split_qty < 0 then raise exception 'Quantidade da grade inválida.'; end if;
        update public.product_variants
        set stock_quantity = stock_quantity + v_split_qty,
            cost_price = case when v_item.unit_cost > 0 then v_item.unit_cost else cost_price end,
            updated_at = now()
        where id = (v_split ->> 'variant_id')::uuid and product_id = v_item.product_id and organization_id = v_org;
        if not found then raise exception 'Combinação da grade não pertence a %.', v_item.product_name; end if;
      end loop;
      perform set_config('unyx.grid_batch', '0', true);
      perform public.grid_sync_product(v_item.product_id);
    end if;

    update public.purchase_order_items set received_quantity = received_quantity + v_qty where id = v_item.id;
    v_value := v_value + v_qty * v_item.unit_cost;
  end loop;

  update public.purchase_orders po
  set status = case when not exists (
        select 1 from public.purchase_order_items i
        where i.purchase_order_id = p_po and i.received_quantity < i.quantity) then 'received' else 'partial' end
  where po.id = p_po
  returning * into v_po;

  if v_value > 0 then
    select name into v_supplier from public.suppliers where id = v_po.supplier_id;
    v_each := trunc(v_value / v_n, 2);
    v_rest := round(v_value, 2) - v_each * v_n;
    for i in 1 .. v_n loop
      insert into public.payables (organization_id, supplier_id, purchase_order_id, description, category,
                                   installment_no, installments_total, amount, due_date, created_by)
      values (v_org, v_po.supplier_id, p_po, 'Compra ' || v_po.number || ' - ' || coalesce(v_supplier, ''), 'Compras',
              i, v_n, case when i = v_n then v_each + v_rest else v_each end,
              coalesce(p_first_due, current_date + 30) + (i - 1) * 30, public.current_profile_id());
    end loop;
  end if;

  return v_po;
end;
$function$;

-- Devolução: produto com grade volta para a combinação vendida.
CREATE OR REPLACE FUNCTION public.register_sale_return(p_sale uuid, p_items jsonb, p_reason text DEFAULT NULL::text, p_refund_method text DEFAULT 'none'::text, p_restock boolean DEFAULT true, p_kind text DEFAULT 'return'::text)
 RETURNS sale_returns
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$

declare

  v_org uuid := public.current_organization_id();

  v_sale public.sales%rowtype;

  v_ret public.sale_returns;

  v_item jsonb;

  v_si public.sale_items%rowtype;

  v_qty numeric;

  v_already numeric;

  v_total numeric := 0;

  v_unit numeric;

begin

  if v_org is null or not public.has_permission('pos_sales') then raise exception 'Sem permissao.'; end if;



  select * into v_sale from public.sales where id = p_sale and organization_id = v_org;

  if not found then raise exception 'Venda nao encontrada.'; end if;

  if v_sale.status not in ('completed', 'refunded') then raise exception 'So vendas concluidas podem ter devolucao.'; end if;

  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then raise exception 'Escolha ao menos um item.'; end if;



  insert into public.sale_returns (organization_id, branch_id, sale_id, customer_id, kind, reason,

                                   refund_method, restocked, created_by)

  values (v_org, v_sale.branch_id, p_sale, v_sale.customer_id, p_kind, p_reason,

          p_refund_method, p_restock, public.current_profile_id())

  returning * into v_ret;



  for v_item in select * from jsonb_array_elements(p_items) loop

    v_qty := (v_item ->> 'quantity')::numeric;

    if v_qty is null or v_qty <= 0 then raise exception 'Quantidade invalida.'; end if;



    select * into v_si from public.sale_items

    where id = (v_item ->> 'sale_item_id')::uuid and sale_id = p_sale and organization_id = v_org;

    if not found then raise exception 'Item nao pertence a esta venda.'; end if;



    select coalesce(sum(quantity), 0) into v_already

    from public.sale_return_items where sale_item_id = v_si.id;

    if v_already + v_qty > v_si.quantity then

      raise exception 'Devolucao maior que a quantidade vendida de %.', v_si.product_name;

    end if;



    -- Valor devolvido proporcional ao total do item (ja com o desconto dele).

    v_unit := case when v_si.quantity > 0 then v_si.total_amount / v_si.quantity else 0 end;

    insert into public.sale_return_items (organization_id, return_id, sale_item_id, product_id, product_name,

                                          quantity, unit_price, total_amount)

    values (v_org, v_ret.id, v_si.id, v_si.product_id, v_si.product_name, v_qty, v_unit, round(v_unit * v_qty, 2));

    v_total := v_total + round(v_unit * v_qty, 2);



    if p_restock and v_si.product_id is not null then
      if public.product_has_grid(v_si.product_id) then
        -- Produto com grade: volta para a combinação vendida.
        if v_si.variant_id is null then
          raise exception 'A venda de % não tem tamanho/cor; registre a volta ao estoque pela grade.', v_si.product_name;
        end if;
        perform public.grid_apply_variant(v_si.variant_id, 'return', v_qty, 'Devolucao da venda', 'sale_return', v_ret.id);
        perform public.grid_sync_product(v_si.product_id);
      else
        perform public.register_stock_movement(v_si.product_id, 'return', v_qty, null, null, null, null,
                                               'Devolucao da venda', 'sale_return', v_ret.id);
      end if;
    end if;

  end loop;



  update public.sale_returns

  set refund_amount = case when p_refund_method = 'none' then 0 else v_total end

  where id = v_ret.id

  returning * into v_ret;



  -- Devolveu tudo? A venda passa a "refunded".

  if not exists (

    select 1 from public.sale_items si

    where si.sale_id = p_sale

      and si.quantity > (select coalesce(sum(quantity), 0) from public.sale_return_items where sale_item_id = si.id)

  ) then

    update public.sales set status = 'refunded', updated_at = now() where id = p_sale;

  end if;



  return v_ret;

end;

$function$;

drop function if exists public.greatest_one(text[]);
revoke all on function public.grid_sync_product(uuid) from public, anon, authenticated;
revoke all on function public.grid_apply_variant(uuid, text, numeric, text, text, uuid, numeric) from public, anon, authenticated;
revoke all on function public.products_guard_grid_stock() from public, anon, authenticated;
revoke all on function public.product_variants_grid_sync() from public, anon, authenticated;
revoke all on function public.save_product_grid(uuid, text[], text[]) from public, anon;
revoke all on function public.grid_stock_entry(uuid, jsonb, text, text) from public, anon;
grant execute on function public.save_product_grid(uuid, text[], text[]) to authenticated;
grant execute on function public.grid_stock_entry(uuid, jsonb, text, text) to authenticated;
grant execute on function public.product_has_grid(uuid) to authenticated;
