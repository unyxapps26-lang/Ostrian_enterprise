-- Acesso do garçom: permissão "pos_tables" (Mesas) separada do PDV.
-- O garçom abre comandas, lança pedidos, pede a conta e marca entregue, sem vender no PDV nem fechar a conta.
-- Quem já tinha "pos_sell" (PDV) continua usando as Mesas. Fechar a conta segue exigindo "pos_sell".
-- Rodar depois de restaurant_tables.sql, restaurant_options.sql e restaurant_service_types.sql. Idempotente.

-- ---------------------------------------------------------------- quem já tinha PDV ganha Mesas
insert into public.role_permissions (role, permission)
select rp.role, 'pos_tables' from public.role_permissions rp
 where rp.permission = 'pos_sell'
   and not exists (select 1 from public.role_permissions x where x.role = rp.role and x.permission = 'pos_tables');

update public.user_profiles
   set custom_permissions = array_append(custom_permissions, 'pos_tables')
 where custom_permissions is not null
   and 'pos_sell' = any (custom_permissions)
   and not ('pos_tables' = any (custom_permissions));

-- ---------------------------------------------------------------- checagem: 'pos_tables' aceita quem tem PDV
create or replace function public.restaurant_actor(p_branch uuid, p_perm text default 'pos_sell')
returns table (org_id uuid, profile_id uuid, profile_name text)
language plpgsql stable security definer set search_path = public
as $$
declare v_org uuid := public.current_organization_id();
begin
  if v_org is null then raise exception 'Usuário sem organização.'; end if;
  if not (public.has_permission(p_perm) or (p_perm = 'pos_tables' and public.has_permission('pos_sell'))) then
    raise exception 'Sem permissão para esta ação.';
  end if;
  if not public.has_module(v_org, 'unyx_pos') then raise exception 'Módulo de vendas não contratado.'; end if;
  if p_branch is null or not exists (select 1 from branches b where b.id = p_branch and b.organization_id = v_org) then
    raise exception 'Filial inválida.';
  end if;
  if not public.can_read_branch(p_branch) then raise exception 'Você só pode operar a sua filial.'; end if;
  return query
    select v_org, up.id, up.name from user_profiles up
     where up.auth_user_id = auth.uid() and up.organization_id = v_org and up.active
     limit 1;
end;
$$;

-- ---------------------------------------------------------------- funções do garçom passam a pedir 'pos_tables'
-- Edita a versão que está no banco (fonte da verdade), trocando só a checagem de permissão.
do $$
declare
  r record;
  def text;
  changed text;
begin
  for r in
    select * from (values
      ('public.open_table_order(uuid, uuid, text, integer, text, text, text, timestamptz)',
       'restaurant_actor(p_branch);', 'restaurant_actor(p_branch, ''pos_tables'');'),
      ('public.add_table_order_items(uuid, jsonb)',
       'table_order_for_update(p_order);', 'table_order_for_update(p_order, ''pos_tables'');'),
      ('public.update_table_order(uuid, uuid, integer, text, boolean)',
       'table_order_for_update(p_order);', 'table_order_for_update(p_order, ''pos_tables'');'),
      ('public.cancel_table_order(uuid, text)',
       'table_order_for_update(p_order);', 'table_order_for_update(p_order, ''pos_tables'');'),
      ('public.cancel_table_item(uuid, text)',
       'then ''pos_cash'' else ''pos_sell'' end', 'then ''pos_cash'' else ''pos_tables'' end'),
      ('public.set_table_item_status(uuid, text)',
       'restaurant_actor(i.branch_id, ''pos_sell'')', 'restaurant_actor(i.branch_id, ''pos_tables'')')
    ) as t(fn, old_text, new_text)
  loop
    def := pg_get_functiondef(r.fn::regprocedure);
    if position(r.new_text in def) > 0 then
      continue; -- já aplicado
    end if;
    changed := replace(def, r.old_text, r.new_text);
    if changed = def then
      raise exception 'Não achei a checagem de permissão em %: confira a função antes de rodar.', r.fn;
    end if;
    execute changed;
  end loop;
end;
$$;

-- ---------------------------------------------------------------- leitura das mesas e comandas
do $$
declare t text;
begin
  foreach t in array array['restaurant_tables', 'table_orders', 'table_order_items'] loop
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated
                    using (organization_id = public.current_organization_id()
                           and public.can_read_branch(branch_id)
                           and (public.has_permission(''pos_sell'') or public.has_permission(''pos_tables'')
                                or public.has_permission(''production_orders'')))',
                   t || '_read', t);
  end loop;
end;
$$;

notify pgrst, 'reload schema';
