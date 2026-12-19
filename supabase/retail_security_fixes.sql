-- Atacado/Varejo: correções da revisão (2026-12-18).
-- 1. Senha do gerente: funcionário marcado "pode autorizar" (employee_pos_credentials.can_authorize) libera
--    preço abaixo da tabela, desconto acima de 10% e venda de mercadoria reservada. pos_authorize confere a
--    senha de PDV dele e devolve uma liberação de uso único (10 min, só para aquele caixa).
-- 2. Preço conferido no banco: em empresa de Atacado/Varejo, pos_complete_sale recusa (sem a liberação)
--    preço abaixo do menor preço válido: cadastro/combinação, tabela do cliente ou de atacado (faixa pela
--    quantidade), embalagem com preço e o preço combinado no pedido que está sendo faturado.
-- 3. Filiais nunca se misturam: orçamentos/pedidos só da filial do usuário (RLS e funções), venda só na
--    filial do caixa.
-- 4. Reserva de estoque: o pedido só nasce com estoque livre (estoque menos o reservado em outros pedidos
--    abertos); venda avulsa que usa mercadoria reservada pede o gerente.
-- 5. Pedido mínimo (organizations.min_sales_order_amount), conferido ao virar pedido.
-- 6. O faturamento do pedido acontece dentro da venda (p_sales_order), na mesma transação.
-- 7. Crédito liberado pelo gerente vale uma vez só para a venda do pedido.
-- Seguro rodar mais de uma vez.

-- ============================================================ 1. senha do gerente
alter table public.employee_pos_credentials add column if not exists can_authorize boolean not null default false;

create table if not exists public.pos_authorizations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  branch_id        uuid references public.branches(id) on delete set null,
  cash_session_id  uuid not null references public.cash_sessions(id) on delete cascade,
  employee_id      uuid references public.employees(id) on delete set null,
  employee_name    text not null,
  reason           text,
  token_hash       text not null unique,
  created_by       uuid references public.user_profiles(id) on delete set null,
  expires_at       timestamptz not null,
  used_at          timestamptz,
  sale_id          uuid references public.sales(id) on delete set null,
  created_at       timestamptz not null default now()
);
create index if not exists idx_pos_authorizations_session on public.pos_authorizations (cash_session_id);
alter table public.pos_authorizations enable row level security;
revoke all on public.pos_authorizations from anon, authenticated;

-- Marca/desmarca quem pode autorizar. Só proprietário, administrador ou gerente (da filial do funcionário).
create or replace function public.pos_set_authorizer(p_employee uuid, p_can boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_emp record;
begin
  if v_org is null or public.current_user_role() not in ('owner', 'admin', 'branch_manager') then
    raise exception 'Só proprietário, administrador ou gerente escolhe quem autoriza no PDV.';
  end if;
  select e.id, e.branch_id, e.name into v_emp from employees e where e.id = p_employee and e.organization_id = v_org;
  if not found or not public.can_read_branch(v_emp.branch_id) then raise exception 'Colaborador não encontrado.'; end if;
  if coalesce(p_can, false) and not exists (select 1 from employee_pos_credentials where employee_id = p_employee) then
    raise exception 'Defina antes a senha do PDV de %: é com ela que ele autoriza.', v_emp.name;
  end if;
  update employee_pos_credentials set can_authorize = coalesce(p_can, false), updated_at = now() where employee_id = p_employee;
  insert into audit_logs (organization_id, branch_id, user_id, action, entity_type, entity_id, new_value)
  values (v_org, v_emp.branch_id, public.current_profile_id(), 'pos_authorizer_set', 'employees', p_employee,
          jsonb_build_object('can_authorize', coalesce(p_can, false)));
end;
$$;
revoke all on function public.pos_set_authorizer(uuid, boolean) from public, anon;
grant execute on function public.pos_set_authorizer(uuid, boolean) to authenticated;

-- Quem pode autorizar (só nomes). p_branch nulo = todas as filiais que o usuário enxerga.
create or replace function public.pos_list_authorizers(p_branch uuid default null)
returns table (employee_id uuid, employee_name text, branch_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select e.id, e.name, e.branch_id
    from employees e
    join employee_pos_credentials c on c.employee_id = e.id
   where e.organization_id = public.current_organization_id()
     and e.active and c.active and c.can_authorize
     and (p_branch is null or e.branch_id = p_branch)
     and public.can_read_branch(e.branch_id)
     and (public.has_permission('pos_sell') or public.has_permission('employees'))
   order by e.name;
$$;
revoke all on function public.pos_list_authorizers(uuid) from public, anon;
grant execute on function public.pos_list_authorizers(uuid) to authenticated;

-- Gerente digita a senha do PDV dele no caixa: devolve {token, name} ou {error}.
-- Senha errada não lança erro (para o contador de tentativas ficar gravado); 5 erros bloqueiam 15 min.
create or replace function public.pos_authorize(p_session uuid, p_employee uuid, p_password text, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_org uuid := public.current_organization_id();
  v_session record;
  v_emp record;
  v_attempts integer;
  v_token text;
begin
  if v_org is null or not public.has_permission('pos_sell') then raise exception 'Sem permissão.'; end if;
  select cs.id, cs.branch_id, cs.status into v_session from cash_sessions cs where cs.id = p_session and cs.organization_id = v_org;
  if not found or v_session.status <> 'open' then raise exception 'Caixa não encontrado ou encerrado.'; end if;
  if not public.can_read_branch(v_session.branch_id) then raise exception 'Este caixa é de outra filial.'; end if;

  select e.id, e.name, e.branch_id, e.active, c.pin_hash, c.active as cred_active, c.can_authorize, c.locked_until
    into v_emp
    from employees e left join employee_pos_credentials c on c.employee_id = e.id
   where e.id = p_employee and e.organization_id = v_org;
  if not found or not v_emp.active or v_emp.branch_id is distinct from v_session.branch_id
     or not coalesce(v_emp.can_authorize, false) or not coalesce(v_emp.cred_active, false) or v_emp.pin_hash is null then
    raise exception 'Este colaborador não autoriza neste caixa.';
  end if;
  if v_emp.locked_until is not null and v_emp.locked_until > now() then
    raise exception 'Senha bloqueada por excesso de tentativas. Tente de novo em % minuto(s).',
      greatest(1, ceil(extract(epoch from (v_emp.locked_until - now())) / 60)::integer);
  end if;

  if crypt(coalesce(p_password, ''), v_emp.pin_hash) <> v_emp.pin_hash then
    update employee_pos_credentials
       set failed_attempts = failed_attempts + 1,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end
     where employee_pos_credentials.employee_id = p_employee
    returning failed_attempts into v_attempts;
    if v_attempts >= 5 then
      update employee_pos_credentials set failed_attempts = 0 where employee_pos_credentials.employee_id = p_employee;
    end if;
    return jsonb_build_object('error', 'Senha do gerente inválida.');
  end if;

  update employee_pos_credentials set failed_attempts = 0, locked_until = null
   where employee_pos_credentials.employee_id = p_employee and (failed_attempts <> 0 or locked_until is not null);

  v_token := encode(gen_random_bytes(16), 'hex');
  insert into pos_authorizations (organization_id, branch_id, cash_session_id, employee_id, employee_name, reason,
                                  token_hash, created_by, expires_at)
  values (v_org, v_session.branch_id, p_session, v_emp.id, v_emp.name, nullif(left(btrim(coalesce(p_reason, '')), 300), ''),
          encode(digest(v_token, 'sha256'), 'hex'), public.current_profile_id(), now() + interval '10 minutes');

  insert into audit_logs (organization_id, branch_id, user_id, action, entity_type, entity_id, new_value)
  values (v_org, v_session.branch_id, public.current_profile_id(), 'pos_manager_authorized', 'cash_sessions', p_session,
          jsonb_build_object('employee_id', v_emp.id, 'employee_name', v_emp.name, 'reason', p_reason));

  return jsonb_build_object('token', v_token, 'name', v_emp.name);
end;
$$;
revoke all on function public.pos_authorize(uuid, uuid, text, text) from public, anon;
grant execute on function public.pos_authorize(uuid, uuid, text, text) to authenticated;

-- ============================================================ 2. menor preço válido
create or replace function public.retail_price_floor(
  p_org uuid, p_product uuid, p_variant uuid, p_quantity numeric, p_customer uuid, p_sales_order uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select least(
    (select coalesce(v.price, p.price)
       from products p
       left join product_variants v on v.id = p_variant and v.product_id = p.id
      where p.id = p_product and p.organization_id = p_org),
    (select min(t.price) from (
       select distinct on (pp.price_table_id) pp.price
         from product_prices pp
         join price_tables pt on pt.id = pp.price_table_id and pt.organization_id = p_org and pt.active
        where pp.product_id = p_product
          and pp.min_quantity <= p_quantity
          and (pt.kind = 'wholesale'
               or pt.id = (select c.price_table_id from customers c where c.id = p_customer and c.organization_id = p_org))
        order by pp.price_table_id, pp.min_quantity desc) t),
    (select min(round(pk.price / pk.units, 2))
       from product_packagings pk
      where pk.product_id = p_product and pk.organization_id = p_org and pk.active is not false
        and pk.price > 0 and pk.units > 1 and p_quantity >= pk.units),
    (select min(qi.unit_price) from quote_items qi
      where p_sales_order is not null and qi.quote_id = p_sales_order and qi.product_id = p_product)
  );
$$;
revoke all on function public.retail_price_floor(uuid, uuid, uuid, numeric, uuid, uuid) from public, anon, authenticated;

-- Reservado em pedidos abertos (fora o pedido informado).
create or replace function public.sales_order_reserved(p_org uuid, p_product uuid, p_except uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(qi.quantity), 0)
    from quote_items qi
    join quotes q on q.id = qi.quote_id
   where q.organization_id = p_org
     and q.order_status in ('awaiting_credit', 'approved', 'picking', 'checked')
     and qi.product_id = p_product
     and q.id is distinct from p_except;
$$;
revoke all on function public.sales_order_reserved(uuid, uuid, uuid) from public, anon, authenticated;

-- ============================================================ venda no PDV
-- Igual à versão anterior, mais: filial, conferência de preço/desconto/reserva no Atacado/Varejo e no
-- Supermercado, e
-- faturamento do pedido (p_sales_order) na mesma transação.
drop function if exists public.pos_complete_sale(uuid, uuid, uuid, jsonb, jsonb, uuid, text, uuid, text, business_segment, text, numeric, text);

create or replace function public.pos_complete_sale(
  p_branch_id uuid, p_session_id uuid, p_post_id uuid default null::uuid, p_items jsonb default '[]'::jsonb,
  p_payments jsonb default '[]'::jsonb, p_operator_employee_id uuid default null::uuid, p_operator_password text default null::text,
  p_customer_id uuid default null::uuid, p_customer_name text default null::text,
  p_sale_mode business_segment default 'retail_store'::business_segment, p_manager_authorization text default null::text,
  p_discount_amount numeric default 0, p_notes text default null::text, p_sales_order uuid default null::uuid)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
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
  v_retail boolean;
  v_session_branch uuid;
  v_quote quotes%rowtype;
  v_reasons text[] := '{}';
  v_line record;
  v_floor numeric;
  v_stock numeric;
  v_reserved numeric;
  v_auth pos_authorizations%rowtype;
  v_auth_ok boolean := false;
  v_manager_text text;
begin
  v_org_id := current_organization_id();
  if v_org_id is null then raise exception 'Usuário sem organização.'; end if;
  v_retail := (select segment in ('retail_store', 'supermarket') from organizations where id = v_org_id);

  select id into v_user_id from user_profiles
    where auth_user_id = auth.uid() and organization_id = v_org_id;

  select branch_id into v_session_branch from cash_sessions
   where id = p_session_id and organization_id = v_org_id and status = 'open';
  if not found then
    raise exception 'Sessão de caixa não encontrada ou já encerrada.';
  end if;
  if not public.can_read_branch(p_branch_id) then
    raise exception 'Esta filial está fora do seu acesso.';
  end if;
  if v_retail and v_session_branch is distinct from p_branch_id then
    raise exception 'Este caixa é de outra filial.';
  end if;

  perform 1
  from public.pos_verify_operator(p_session_id, p_operator_employee_id, p_operator_password);
  -- Senha errada volta sem linhas (o contador de tentativas fica no pos_verify_operator).
  if not found then
    raise exception 'Senha do PDV inválida.';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_subtotal := v_subtotal
      + ((v_item->>'quantity')::numeric * (v_item->>'unit_price')::numeric);
  end loop;
  v_total := v_subtotal - coalesce(p_discount_amount, 0);

  -- Pedido de venda sendo faturado.
  if p_sales_order is not null then
    select * into v_quote from quotes where id = p_sales_order and organization_id = v_org_id for update;
    if not found or v_quote.order_status is null then raise exception 'Pedido de venda não encontrado.'; end if;
    if v_quote.order_status not in ('approved', 'picking', 'checked') then
      raise exception 'O pedido % precisa estar liberado para ser faturado.', v_quote.number;
    end if;
    if not public.can_read_branch(v_quote.branch_id) or (v_quote.branch_id is not null and v_quote.branch_id <> p_branch_id) then
      raise exception 'O pedido % é de outra filial.', v_quote.number;
    end if;
    if v_quote.customer_id is not null and v_quote.customer_id is distinct from p_customer_id then
      raise exception 'O pedido % é de outro cliente.', v_quote.number;
    end if;
  end if;

  -- Atacado/Varejo e Supermercado: preço, desconto e reserva conferidos aqui, não só na tela.
  if v_retail then
    for v_line in
      select (e->>'product_id')::uuid as product_id,
             nullif(e->>'variant_id', '')::uuid as variant_id,
             (e->>'unit_price')::numeric as unit_price,
             coalesce(e->>'product_name', 'item') as product_name
        from jsonb_array_elements(p_items) e
       where nullif(e->>'product_id', '') is not null
    loop
      v_floor := public.retail_price_floor(v_org_id, v_line.product_id, v_line.variant_id,
        (select coalesce(sum((e->>'quantity')::numeric), 0) from jsonb_array_elements(p_items) e
          where nullif(e->>'product_id', '')::uuid = v_line.product_id),
        p_customer_id, p_sales_order);
      if v_floor is not null and v_line.unit_price < v_floor - 0.01 then
        v_reasons := v_reasons || ('preço abaixo da tabela em ' || v_line.product_name);
      end if;
    end loop;

    if coalesce(p_discount_amount, 0) > greatest(v_subtotal * 0.10, coalesce(v_quote.discount_amount, 0)) + 0.01 then
      v_reasons := v_reasons || 'desconto acima de 10%'::text;
    end if;

    for v_line in
      select (e->>'product_id')::uuid as product_id, sum((e->>'quantity')::numeric) as quantity
        from jsonb_array_elements(p_items) e
       where nullif(e->>'product_id', '') is not null
       group by 1
    loop
      select p.stock_quantity into v_stock from products p
       where p.id = v_line.product_id and p.organization_id = v_org_id and coalesce(p.track_inventory, true);
      if found then
        v_reserved := public.sales_order_reserved(v_org_id, v_line.product_id, p_sales_order);
        if v_reserved > 0 and coalesce(v_stock, 0) - v_line.quantity < v_reserved - 0.0005 then
          v_reasons := v_reasons || ('mercadoria reservada para pedido em ' ||
            (select name from products where id = v_line.product_id));
        end if;
      end if;
    end loop;

    if nullif(btrim(coalesce(p_manager_authorization, '')), '') is not null then
      select * into v_auth from pos_authorizations
       where token_hash = encode(extensions.digest(btrim(p_manager_authorization), 'sha256'), 'hex')
         and organization_id = v_org_id and cash_session_id = p_session_id
         and used_at is null and expires_at > now()
       for update;
      v_auth_ok := found;
    end if;

    if cardinality(v_reasons) > 0 and not v_auth_ok then
      if nullif(btrim(coalesce(p_manager_authorization, '')), '') is not null then
        raise exception 'A autorização do gerente expirou ou já foi usada. Peça de novo (%).', array_to_string(v_reasons, '; ');
      end if;
      raise exception 'Precisa da autorização do gerente: %.', array_to_string(v_reasons, '; ');
    end if;
    v_manager_text := case when v_auth_ok then 'Gerente: ' || v_auth.employee_name end;
  else
    v_manager_text := nullif(btrim(p_manager_authorization), '');
  end if;

  insert into sales (
    organization_id, branch_id, cash_session_id, post_id, user_profile_id,
    employee_id, customer_id, customer_name, sale_mode, subtotal, discount_amount, total_amount,
    status, sold_at, manager_authorization, notes
  ) values (
    v_org_id, p_branch_id, p_session_id, p_post_id, v_user_id,
    p_operator_employee_id, p_customer_id, p_customer_name, coalesce(p_sale_mode, 'retail_store'),
    v_subtotal, coalesce(p_discount_amount, 0), v_total,
    'completed', now(), v_manager_text, p_notes
  ) returning id into v_sale_id;

  if v_auth_ok then
    update pos_authorizations set used_at = now(), sale_id = v_sale_id where id = v_auth.id;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_product_id := nullif(v_item->>'product_id', '')::uuid;
    v_variant_id := nullif(v_item->>'variant_id', '')::uuid;
    v_quantity := coalesce((v_item->>'quantity')::numeric, 0);

    insert into sale_items (
      organization_id, sale_id, product_id, variant_id, product_name,
      quantity, unit_price, discount_amount, total_amount
    ) values (
      v_org_id, v_sale_id,
      v_product_id,
      v_variant_id,
      v_item->>'product_name',
      v_quantity,
      (v_item->>'unit_price')::numeric,
      coalesce((v_item->>'discount_amount')::numeric, 0),
      (v_item->>'total_amount')::numeric
    );

    if v_product_id is not null then
      v_track_inventory := false;
      select coalesce(track_inventory, true)
        into v_track_inventory
        from products
       where id = v_product_id and organization_id = v_org_id;

      if coalesce(v_track_inventory, false) then
        if v_variant_id is not null then
          update product_variants
             set stock_quantity = stock_quantity - v_quantity,
                 updated_at = now()
           where id = v_variant_id
             and product_id = v_product_id
             and organization_id = v_org_id;
        else
          update products
             set stock_quantity = stock_quantity - v_quantity,
                 updated_at = now()
           where id = v_product_id
             and organization_id = v_org_id;
        end if;
      end if;
    end if;
  end loop;

  for v_payment in select * from jsonb_array_elements(p_payments) loop
    insert into sale_payments (
      organization_id, sale_id, method, amount, change_amount, status, paid_at
    ) values (
      v_org_id, v_sale_id,
      (v_payment->>'method')::payment_method,
      (v_payment->>'amount')::numeric,
      coalesce((v_payment->>'change_amount')::numeric, 0),
      'confirmed', now()
    );
    if (v_payment->>'method') = 'cash' then
      v_cash_net := v_cash_net + (v_payment->>'amount')::numeric
        - coalesce((v_payment->>'change_amount')::numeric, 0);
    end if;
  end loop;

  if v_cash_net > 0 then
    insert into pos_cash_movements (
      organization_id, branch_id, cash_session_id, post_id, movement_type, amount, created_by
    ) values (v_org_id, p_branch_id, p_session_id, p_post_id, 'sale_cash_in', v_cash_net, v_user_id);

    update cash_sessions
       set expected_amount = expected_amount + v_cash_net, updated_at = now()
     where id = p_session_id;
  end if;

  if p_sales_order is not null then
    update quotes set sale_id = v_sale_id where id = p_sales_order;
    perform public.sales_order_log(p_sales_order, v_org_id, v_quote.order_status, 'invoiced', 'Faturado no PDV');
  end if;

  insert into audit_logs (organization_id, branch_id, user_id, action, entity_type, entity_id, old_value, new_value)
  values (v_org_id, p_branch_id, v_user_id, 'pos_sale_completed', 'sales', v_sale_id, null,
    jsonb_build_object('total', v_total, 'manager', v_manager_text, 'sales_order', p_sales_order));

  return v_sale_id;
end; $function$;

revoke all on function public.pos_complete_sale(uuid, uuid, uuid, jsonb, jsonb, uuid, text, uuid, text, business_segment, text, numeric, text, uuid) from public, anon;
grant execute on function public.pos_complete_sale(uuid, uuid, uuid, jsonb, jsonb, uuid, text, uuid, text, business_segment, text, numeric, text, uuid) to authenticated;

-- ============================================================ 3. filiais nos orçamentos/pedidos
drop policy if exists quotes_all on public.quotes;
create policy quotes_all on public.quotes for all
  using (organization_id = current_organization_id()
         and (has_permission('pos_sell') or has_permission('pos_sales'))
         and can_read_branch(branch_id))
  with check (organization_id = current_organization_id()
              and (has_permission('pos_sell') or has_permission('pos_sales'))
              and can_read_branch(branch_id));

drop policy if exists quote_items_all on public.quote_items;
create policy quote_items_all on public.quote_items for all
  using (organization_id = current_organization_id()
         and (has_permission('pos_sell') or has_permission('pos_sales'))
         and exists (select 1 from quotes q where q.id = quote_items.quote_id and can_read_branch(q.branch_id)))
  with check (organization_id = current_organization_id()
              and (has_permission('pos_sell') or has_permission('pos_sales'))
              and exists (select 1 from quotes q where q.id = quote_items.quote_id and can_read_branch(q.branch_id)));

-- ============================================================ 5. pedido mínimo
alter table public.organizations add column if not exists min_sales_order_amount numeric(12,2);
do $$ begin
  alter table public.organizations add constraint organizations_min_sales_order_check
    check (min_sales_order_amount is null or min_sales_order_amount >= 0);
exception when duplicate_object then null; end $$;

create or replace function public.set_min_sales_order(p_amount numeric)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_old numeric;
  v_new numeric := case when coalesce(p_amount, 0) <= 0 then null else round(p_amount, 2) end;
begin
  if v_org is null or not public.has_permission('settings') then
    raise exception 'Sem permissão para alterar as configurações da empresa.';
  end if;
  select min_sales_order_amount into v_old from organizations where id = v_org for update;
  update organizations set min_sales_order_amount = v_new where id = v_org;
  insert into audit_logs (organization_id, user_id, action, entity_type, entity_id, old_value, new_value)
  values (v_org, public.current_profile_id(), 'set_min_sales_order', 'organization', v_org,
          jsonb_build_object('min_sales_order_amount', v_old), jsonb_build_object('min_sales_order_amount', v_new));
  return v_new;
end;
$$;
revoke all on function public.set_min_sales_order(numeric) from public, anon;
grant execute on function public.set_min_sales_order(numeric) to authenticated;

-- ============================================================ orçamento → pedido (filial, mínimo, reserva)
create or replace function public.convert_quote_to_order(p_quote uuid, p_payment text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_quote quotes%rowtype;
  v_credit jsonb;
  v_problem text;
  v_limit numeric;
  v_open numeric;
  v_overdue numeric;
  v_status text;
  v_min numeric;
  v_short text[] := '{}';
  v_line record;
begin
  if v_org is null or not public.has_permission('pos_sales') then
    raise exception 'Sem permissão para criar pedidos de venda.';
  end if;
  if p_payment is null or p_payment not in ('cash', 'credit') then
    raise exception 'Escolha se o pedido é pago na hora ou a prazo.';
  end if;

  select * into v_quote from quotes where id = p_quote and organization_id = v_org for update;
  if not found or not public.can_read_branch(v_quote.branch_id) then raise exception 'Orçamento não encontrado.'; end if;
  if v_quote.order_status is not null then raise exception 'Este orçamento já virou o pedido %.', v_quote.number; end if;
  if v_quote.status in ('rejected', 'expired') then raise exception 'Orçamento recusado ou vencido não vira pedido.'; end if;
  if not exists (select 1 from quote_items where quote_id = p_quote) then raise exception 'O orçamento não tem itens.'; end if;

  select min_sales_order_amount into v_min from organizations where id = v_org;
  if v_min is not null and v_quote.total_amount < v_min - 0.005 then
    raise exception 'O pedido mínimo é de R$ %; este orçamento tem R$ %.',
      replace(to_char(v_min, 'FM999999990.00'), '.', ','), replace(to_char(v_quote.total_amount, 'FM999999990.00'), '.', ',');
  end if;

  -- Reserva: o pedido só nasce com estoque livre (estoque menos o já reservado em outros pedidos abertos).
  for v_line in
    select qi.product_id, max(p.name) as name, sum(qi.quantity) as quantity, max(p.stock_quantity) as stock
      from quote_items qi
      join products p on p.id = qi.product_id and p.organization_id = v_org and coalesce(p.track_inventory, true)
     where qi.quote_id = p_quote
     group by qi.product_id
  loop
    if v_line.quantity > coalesce(v_line.stock, 0) - public.sales_order_reserved(v_org, v_line.product_id, p_quote) + 0.0005 then
      v_short := v_short || (v_line.name || ' (livre ' ||
        trim(to_char(greatest(0, coalesce(v_line.stock, 0) - public.sales_order_reserved(v_org, v_line.product_id, p_quote)), 'FM999999990.###'), '.') ||
        ', pedido ' || trim(to_char(v_line.quantity, 'FM999999990.###'), '.') || ')');
    end if;
  end loop;
  if cardinality(v_short) > 0 then
    raise exception 'Sem estoque livre para reservar: %. Receba a mercadoria ou ajuste o orçamento.', array_to_string(v_short, '; ');
  end if;

  if p_payment = 'credit' then
    if v_quote.customer_id is null then
      raise exception 'Pedido a prazo precisa de um cliente cadastrado (com limite de crédito).';
    end if;
    v_credit := public.customer_credit(v_quote.customer_id);
    v_limit := coalesce((v_credit->>'credit_limit')::numeric, 0);
    v_open := coalesce((v_credit->>'open_amount')::numeric, 0);
    v_overdue := coalesce((v_credit->>'overdue_amount')::numeric, 0);
    if v_limit <= 0 then
      v_problem := 'cliente sem limite de crédito';
    elsif v_overdue > 0 then
      v_problem := 'cliente com ' || to_char(v_overdue, 'FM999G999G990D00') || ' vencidos';
    elsif v_quote.total_amount > (v_limit - v_open) + 0.005 then
      v_problem := 'limite insuficiente (disponível ' || to_char(greatest(0, v_limit - v_open), 'FM999G999G990D00') || ')';
    end if;
  end if;

  v_status := case when v_problem is null then 'approved' else 'awaiting_credit' end;

  update quotes
     set status = 'approved',
         order_payment = p_payment,
         ordered_at = now()
   where id = p_quote;

  perform public.sales_order_log(p_quote, v_org, null, v_status,
    case when v_problem is null then 'Pedido criado' else 'Crédito: ' || v_problem end);

  return v_status;
end;
$$;
revoke all on function public.convert_quote_to_order(uuid, text) from public, anon;
grant execute on function public.convert_quote_to_order(uuid, text) to authenticated;

-- ============================================================ etapas, faturamento e entrega com filial
create or replace function public.set_sales_order_status(p_quote uuid, p_status text, p_note text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_from text;
  v_branch uuid;
  v_ok boolean;
begin
  if v_org is null or not public.has_permission('pos_sales') then
    raise exception 'Sem permissão para mexer em pedidos de venda.';
  end if;

  select order_status, branch_id into v_from, v_branch from quotes where id = p_quote and organization_id = v_org for update;
  if not found or v_from is null or not public.can_read_branch(v_branch) then raise exception 'Pedido não encontrado.'; end if;

  v_ok := case
    when v_from = 'awaiting_credit' and p_status in ('approved', 'cancelled') then true
    when v_from = 'approved' and p_status in ('picking', 'cancelled') then true
    when v_from = 'picking' and p_status in ('checked', 'approved', 'cancelled') then true
    when v_from = 'checked' and p_status in ('picking', 'cancelled') then true
    when v_from = 'invoiced' and p_status = 'delivered' then true
    else false
  end;
  if not v_ok then
    raise exception 'Não dá para passar o pedido de "%" para "%".', v_from, p_status;
  end if;

  if v_from = 'awaiting_credit' and p_status = 'approved' then
    if not public.can_release_credit() then
      raise exception 'Só proprietário, administrador ou gerente libera crédito.';
    end if;
    if nullif(btrim(coalesce(p_note, '')), '') is null then
      raise exception 'Diga por que o crédito foi liberado.';
    end if;
    update quotes set credit_released_at = now(), credit_released_amount = total_amount where id = p_quote;
  end if;

  if p_status = 'cancelled' and nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception 'Diga o motivo do cancelamento.';
  end if;

  perform public.sales_order_log(p_quote, v_org, v_from, p_status, p_note);
  return p_status;
end;
$$;
revoke all on function public.set_sales_order_status(uuid, text, text) from public, anon;
grant execute on function public.set_sales_order_status(uuid, text, text) to authenticated;

-- Mantida para compatibilidade (o PDV agora fatura dentro de pos_complete_sale).
create or replace function public.mark_sales_order_invoiced(p_quote uuid, p_sale uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_from text;
  v_branch uuid;
begin
  if v_org is null or not (public.has_permission('pos_sell') or public.has_permission('pos_sales')) then
    raise exception 'Sem permissão para faturar pedidos.';
  end if;
  select order_status, branch_id into v_from, v_branch from quotes where id = p_quote and organization_id = v_org for update;
  if not found or v_from is null or not public.can_read_branch(v_branch) then raise exception 'Pedido não encontrado.'; end if;
  if v_from not in ('approved', 'picking', 'checked') then
    raise exception 'O pedido precisa estar liberado para ser faturado (está em "%").', v_from;
  end if;
  if not exists (select 1 from sales where id = p_sale and organization_id = v_org and status = 'completed'
                   and (v_branch is null or branch_id = v_branch)) then
    raise exception 'Venda não encontrada nesta filial.';
  end if;
  if exists (select 1 from quotes where sale_id = p_sale and id <> p_quote) then
    raise exception 'Esta venda já faturou outro pedido.';
  end if;

  update quotes set sale_id = p_sale where id = p_quote;
  perform public.sales_order_log(p_quote, v_org, v_from, 'invoiced', 'Faturado no PDV');
end;
$$;
revoke all on function public.mark_sales_order_invoiced(uuid, uuid) from public, anon;
grant execute on function public.mark_sales_order_invoiced(uuid, uuid) to authenticated;

create or replace function public.link_sales_order_delivery(p_quote uuid, p_delivery uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_branch uuid;
begin
  if v_org is null or not public.has_permission('pos_sales') then
    raise exception 'Sem permissão.';
  end if;
  select branch_id into v_branch from quotes where id = p_quote and organization_id = v_org;
  if not found or not public.can_read_branch(v_branch) then raise exception 'Pedido não encontrado.'; end if;
  if not exists (select 1 from delivery_orders where id = p_delivery and organization_id = v_org
                   and (v_branch is null or branch_id is null or branch_id = v_branch)) then
    raise exception 'Entrega não encontrada nesta filial.';
  end if;
  update quotes set delivery_id = p_delivery
   where id = p_quote and organization_id = v_org and order_status = 'invoiced';
  if not found then raise exception 'Só pedido faturado vai para entrega.'; end if;
end;
$$;
revoke all on function public.link_sales_order_delivery(uuid, uuid) from public, anon;
grant execute on function public.link_sales_order_delivery(uuid, uuid) to authenticated;

-- ============================================================ 7. crédito liberado: uma vez só
create or replace function public.create_receivables(p_customer uuid, p_amount numeric, p_installments integer default 1, p_first_due date default null::date, p_interval_days integer default 30, p_description text default null::text, p_sale uuid default null::uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_org uuid := public.current_organization_id();
  v_cust public.customers%rowtype;
  v_open numeric;
  v_overdue numeric;
  v_each numeric;
  v_rest numeric;
  v_n integer := greatest(1, coalesce(p_installments, 1));
  v_first date := coalesce(p_first_due, current_date + coalesce(
    (select payment_terms_days from public.customers where id = p_customer), 30));
  v_released boolean := false;
  i integer;
begin
  if v_org is null or not (public.has_permission('pos_sales') or public.has_permission('customers') or public.has_permission('pos_sell')) then
    raise exception 'Sem permissao.';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Informe o valor.'; end if;

  select * into v_cust from public.customers where id = p_customer and organization_id = v_org;
  if not found then raise exception 'Cliente nao encontrado.'; end if;
  if v_cust.status is not null and v_cust.status <> 'active' then raise exception 'Cliente inativo.'; end if;

  if p_sale is not null then
    select exists (
      select 1 from public.quotes q
       where q.sale_id = p_sale
         and q.organization_id = v_org
         and q.customer_id = p_customer
         and q.credit_released_at is not null
         and p_amount <= coalesce(q.credit_released_amount, 0) + 0.005
    ) and not exists (
      select 1 from public.receivables r where r.sale_id = p_sale and r.organization_id = v_org
    ) into v_released;
  end if;

  select coalesce(sum(amount - paid_amount), 0),
         coalesce(sum(amount - paid_amount) filter (where due_date < current_date), 0)
  into v_open, v_overdue
  from public.receivables where customer_id = p_customer and status = 'open';

  if not v_released then
    if v_cust.credit_limit <= 0 then
      raise exception 'Este cliente nao tem limite de credito. Defina o limite no cadastro.';
    end if;
    if v_overdue > 0 then
      raise exception 'Cliente inadimplente: ha R$ % vencidos. Regularize antes de vender a prazo.', v_overdue;
    end if;
    if v_open + p_amount > v_cust.credit_limit then
      raise exception 'Limite de credito excedido: limite R$ %, em aberto R$ %, nova venda R$ %.',
        v_cust.credit_limit, v_open, p_amount;
    end if;
  end if;

  v_each := trunc(p_amount / v_n, 2);
  v_rest := p_amount - v_each * v_n;
  for i in 1 .. v_n loop
    insert into public.receivables (organization_id, customer_id, sale_id, description, installment_no,
                                    installments_total, amount, due_date, created_by)
    values (v_org, p_customer, p_sale, p_description, i, v_n,
            case when i = v_n then v_each + v_rest else v_each end,
            v_first + (i - 1) * coalesce(p_interval_days, 30), public.current_profile_id());
  end loop;

  return v_n;
end;
$function$;

notify pgrst, 'reload schema';
