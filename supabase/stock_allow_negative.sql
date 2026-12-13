-- Estoque negativo permitido (2026-12-12).
--
-- Antes, toda baixa travava o saldo em zero (greatest(0, ...)): vender mais do que o sistema
-- tinha sumia com a diferença sem aviso. Agora o saldo do produto pode ficar negativo, que é
-- o que acontece de verdade quando se vende antes de lançar a compra ou o inventário está
-- desatualizado. Os lotes (stock_lots) continuam sem ficar negativos: são quantidades físicas.
-- Definições copiadas do banco em produção; só as linhas de baixa do produto mudaram.

CREATE OR REPLACE FUNCTION public.pos_complete_sale(p_branch_id uuid, p_session_id uuid, p_post_id uuid DEFAULT NULL::uuid, p_items jsonb DEFAULT '[]'::jsonb, p_payments jsonb DEFAULT '[]'::jsonb, p_operator_employee_id uuid DEFAULT NULL::uuid, p_operator_password text DEFAULT NULL::text, p_customer_id uuid DEFAULT NULL::uuid, p_customer_name text DEFAULT NULL::text, p_sale_mode business_segment DEFAULT 'retail_store'::business_segment, p_manager_authorization text DEFAULT NULL::text, p_discount_amount numeric DEFAULT 0, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_org_id   uuid;
  v_user_id  uuid;
  v_sale_id  uuid;
  v_subtotal numeric := 0;
  v_total    numeric;
  v_cash_net numeric := 0;
  v_item     jsonb;
  v_payment  jsonb;
  v_product_id uuid;
  v_variant_id uuid;
  v_quantity numeric;
  v_track_inventory boolean;
BEGIN
  v_org_id := current_organization_id();
  IF v_org_id IS NULL THEN RAISE EXCEPTION 'Usuário sem organização.'; END IF;

  SELECT id INTO v_user_id FROM user_profiles
    WHERE auth_user_id = auth.uid() AND organization_id = v_org_id;

  IF NOT EXISTS (
    SELECT 1 FROM cash_sessions
     WHERE id = p_session_id AND organization_id = v_org_id AND status = 'open'
  ) THEN
    RAISE EXCEPTION 'Sessão de caixa não encontrada ou já encerrada.';
  END IF;

  PERFORM 1
  FROM public.pos_verify_operator(p_session_id, p_operator_employee_id, p_operator_password);
  -- Senha errada volta sem linhas (o contador de tentativas fica no pos_verify_operator).
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Senha do PDV inválida.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_subtotal := v_subtotal
      + ((v_item->>'quantity')::numeric * (v_item->>'unit_price')::numeric);
  END LOOP;
  v_total := v_subtotal - COALESCE(p_discount_amount, 0);

  INSERT INTO sales (
    organization_id, branch_id, cash_session_id, post_id, user_profile_id,
    employee_id, customer_id, customer_name, sale_mode, subtotal, discount_amount, total_amount,
    status, sold_at, manager_authorization, notes
  ) VALUES (
    v_org_id, p_branch_id, p_session_id, p_post_id, v_user_id,
    p_operator_employee_id, p_customer_id, p_customer_name, COALESCE(p_sale_mode, 'retail_store'),
    v_subtotal, COALESCE(p_discount_amount, 0), v_total,
    'completed', now(), NULLIF(btrim(p_manager_authorization), ''), p_notes
  ) RETURNING id INTO v_sale_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_product_id := NULLIF(v_item->>'product_id', '')::uuid;
    v_variant_id := NULLIF(v_item->>'variant_id', '')::uuid;
    v_quantity := COALESCE((v_item->>'quantity')::numeric, 0);

    INSERT INTO sale_items (
      organization_id, sale_id, product_id, variant_id, product_name,
      quantity, unit_price, discount_amount, total_amount
    ) VALUES (
      v_org_id, v_sale_id,
      v_product_id,
      v_variant_id,
      v_item->>'product_name',
      v_quantity,
      (v_item->>'unit_price')::numeric,
      COALESCE((v_item->>'discount_amount')::numeric, 0),
      (v_item->>'total_amount')::numeric
    );

    IF v_product_id IS NOT NULL THEN
      v_track_inventory := false;
      SELECT COALESCE(track_inventory, true)
        INTO v_track_inventory
        FROM products
       WHERE id = v_product_id AND organization_id = v_org_id;

      IF COALESCE(v_track_inventory, false) THEN
        IF v_variant_id IS NOT NULL THEN
          UPDATE product_variants
             SET stock_quantity = stock_quantity - v_quantity,
                 updated_at = now()
           WHERE id = v_variant_id
             AND product_id = v_product_id
             AND organization_id = v_org_id;
        ELSE
          UPDATE products
             SET stock_quantity = stock_quantity - v_quantity,
                 updated_at = now()
           WHERE id = v_product_id
             AND organization_id = v_org_id;
        END IF;
      END IF;
    END IF;
  END LOOP;

  FOR v_payment IN SELECT * FROM jsonb_array_elements(p_payments) LOOP
    INSERT INTO sale_payments (
      organization_id, sale_id, method, amount, change_amount, status, paid_at
    ) VALUES (
      v_org_id, v_sale_id,
      (v_payment->>'method')::payment_method,
      (v_payment->>'amount')::numeric,
      COALESCE((v_payment->>'change_amount')::numeric, 0),
      'confirmed', now()
    );
    IF (v_payment->>'method') = 'cash' THEN
      v_cash_net := v_cash_net + (v_payment->>'amount')::numeric
        - COALESCE((v_payment->>'change_amount')::numeric, 0);
    END IF;
  END LOOP;

  IF v_cash_net > 0 THEN
    INSERT INTO pos_cash_movements (
      organization_id, branch_id, cash_session_id, post_id, movement_type, amount, created_by
    ) VALUES (v_org_id, p_branch_id, p_session_id, p_post_id, 'sale_cash_in', v_cash_net, v_user_id);

    UPDATE cash_sessions
       SET expected_amount = expected_amount + v_cash_net, updated_at = now()
     WHERE id = p_session_id;
  END IF;

  INSERT INTO audit_logs (organization_id, branch_id, user_id, action, entity_type, entity_id, old_value, new_value)
  VALUES (v_org_id, p_branch_id, v_user_id, 'pos_sale_completed', 'sales', v_sale_id, NULL,
    jsonb_build_object('total', v_total));

  RETURN v_sale_id;
END; $function$;

CREATE OR REPLACE FUNCTION public.consume_recipe_on_sale()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r record;
  v_wh uuid;
  v_qty numeric;
  v_prev text;
begin
  if new.product_id is null or coalesce(new.quantity, 0) <= 0 then return new; end if;
  if not exists (select 1 from public.recipes where product_id = new.product_id and active) then return new; end if;

  v_prev := coalesce(current_setting('unyx.skip_stock_log', true), '');
  v_wh := public.get_default_warehouse(new.organization_id);

  for r in
    select ri.ingredient_id, ri.quantity, ri.waste_pct, rc.yield_portions, p.cost_price
      from public.recipes rc
      join public.recipe_items ri on ri.recipe_id = rc.id
      join public.products p on p.id = ri.ingredient_id
     where rc.product_id = new.product_id and rc.organization_id = new.organization_id and rc.active
       and coalesce(p.track_inventory, true)
  loop
    v_qty := round(new.quantity * r.quantity * (1 + r.waste_pct / 100) / r.yield_portions, 4);
    if v_qty <= 0 then continue; end if;
    perform set_config('unyx.skip_stock_log', '1', true);
    update public.products
       set stock_quantity = stock_quantity - v_qty, updated_at = now()
     where id = r.ingredient_id;
    perform set_config('unyx.skip_stock_log', v_prev, true);
    insert into public.stock_movements
      (organization_id, product_id, warehouse_id, kind, quantity, unit_cost, reason, ref_type, ref_id)
    values (new.organization_id, r.ingredient_id, v_wh, 'out', -v_qty, r.cost_price,
            left('Consumo pela ficha técnica: ' || coalesce(new.product_name, ''), 200), 'sale_recipe', new.sale_id);
  end loop;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.register_stock_movement(p_product uuid, p_kind text, p_quantity numeric, p_warehouse uuid DEFAULT NULL::uuid, p_lot_code text DEFAULT NULL::text, p_expires_on date DEFAULT NULL::date, p_unit_cost numeric DEFAULT NULL::numeric, p_reason text DEFAULT NULL::text, p_ref_type text DEFAULT NULL::text, p_ref_id uuid DEFAULT NULL::uuid)
 RETURNS stock_movements
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_org uuid := public.current_organization_id();
  v_wh uuid;
  v_signed numeric;
  v_row public.stock_movements;
begin
  if v_org is null or not (public.has_permission('pos_products') or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'Sem permissao para movimentar o estoque.';
  end if;
  if p_kind not in ('in', 'out', 'adjust', 'return') then raise exception 'Tipo de movimentacao invalido.'; end if;
  if p_quantity is null or p_quantity = 0 then raise exception 'Informe a quantidade.'; end if;
  if p_kind <> 'adjust' and p_quantity < 0 then raise exception 'A quantidade deve ser positiva.'; end if;
  if not exists (select 1 from public.products where id = p_product and organization_id = v_org) then
    raise exception 'Produto nao encontrado.';
  end if;

  v_wh := coalesce(p_warehouse, public.get_default_warehouse(v_org));
  if not exists (select 1 from public.warehouses where id = v_wh and organization_id = v_org) then
    raise exception 'Deposito nao encontrado.';
  end if;

  v_signed := case when p_kind = 'out' then -p_quantity else p_quantity end;

  perform set_config('unyx.skip_stock_log', '1', true);
  update public.products
  set stock_quantity = stock_quantity + v_signed,
      cost_price = case when p_kind = 'in' and p_unit_cost is not null and p_unit_cost > 0 then p_unit_cost else cost_price end,
      updated_at = now()
  where id = p_product and organization_id = v_org;
  perform set_config('unyx.skip_stock_log', '0', true);

  if nullif(trim(p_lot_code), '') is not null then
    insert into public.stock_lots (organization_id, product_id, warehouse_id, lot_code, expires_on, quantity)
    values (v_org, p_product, v_wh, trim(p_lot_code), p_expires_on, greatest(0, v_signed))
    on conflict (product_id, warehouse_id, lot_code) do update
      set quantity = greatest(0, public.stock_lots.quantity + v_signed),
          expires_on = coalesce(excluded.expires_on, public.stock_lots.expires_on);
  end if;

  insert into public.stock_movements
    (organization_id, product_id, warehouse_id, kind, quantity, unit_cost, lot_code, expires_on, reason, ref_type, ref_id, created_by)
  values (v_org, p_product, v_wh, p_kind, v_signed, p_unit_cost, nullif(trim(p_lot_code), ''), p_expires_on,
          p_reason, p_ref_type, p_ref_id, public.current_profile_id())
  returning * into v_row;

  return v_row;
end;
$function$;

notify pgrst, 'reload schema';
