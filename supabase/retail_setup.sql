-- Atacado/Varejo: como a loja vende (2026-12-18).
-- - organizations.sales_mode: 'retail' (consumidor final), 'wholesale' (por volume, para empresas) ou 'both' (atacarejo).
--   Só faz sentido no segmento retail_store; nos outros fica nulo.
-- - set_retail_sales_mode(p_mode): o dono escolhe (no primeiro acesso ou em Configurações). Quando vende no atacado,
--   cria a tabela de preço "Atacado" se a empresa ainda não tiver uma tabela de atacado. Idempotente.
-- Seguro rodar mais de uma vez.

alter table public.organizations add column if not exists sales_mode text;

do $$ begin
  alter table public.organizations
    add constraint organizations_sales_mode_check check (sales_mode is null or sales_mode in ('retail', 'wholesale', 'both'));
exception when duplicate_object then null; end $$;

create or replace function public.set_retail_sales_mode(p_mode text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_segment public.business_segment;
  v_old text;
  v_created boolean := false;
begin
  if v_org is null or not public.has_permission('settings') then
    raise exception 'Sem permissão para alterar as configurações da empresa.';
  end if;
  if p_mode is null or p_mode not in ('retail', 'wholesale', 'both') then
    raise exception 'Escolha como a loja vende: varejo, atacado ou os dois.';
  end if;

  select segment, sales_mode into v_segment, v_old from organizations where id = v_org for update;
  if v_segment is distinct from 'retail_store' then
    raise exception 'O modo de venda vale só para empresas de Atacado/Varejo.';
  end if;

  update organizations set sales_mode = p_mode where id = v_org;

  if p_mode in ('wholesale', 'both')
     and not exists (select 1 from price_tables where organization_id = v_org and kind = 'wholesale') then
    insert into price_tables (organization_id, name, kind, active) values (v_org, 'Atacado', 'wholesale', true);
    v_created := true;
  end if;

  insert into audit_logs (organization_id, user_id, action, entity_type, entity_id, old_value, new_value)
  select v_org, up.id, 'set_sales_mode', 'organization', v_org,
         jsonb_build_object('sales_mode', v_old),
         jsonb_build_object('sales_mode', p_mode, 'created_wholesale_table', v_created)
    from user_profiles up
   where up.auth_user_id = auth.uid() and up.organization_id = v_org
   limit 1;

  return p_mode;
end;
$$;

revoke all on function public.set_retail_sales_mode(text) from public, anon;
grant execute on function public.set_retail_sales_mode(text) to authenticated;
