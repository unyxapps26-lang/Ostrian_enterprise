-- Cardápio público (mesa e pedido de casa) dependia de has_module, que chamava org_entitlements.
-- org_entitlements devolve null para quem não é da empresa (visitante sem login), então has_module
-- sempre dava falso para o cliente e o cardápio nunca aceitava pedidos com a cobrança ligada.
-- Agora has_module consulta o plano por dentro (marcação local da transação) e segue a mesma regra
-- do app (src/lib/entitlements.ts): cobrança desligada, empresa sem assinatura ou contrato antigo
-- liberam tudo; módulo fora da lista também fica liberado.

do $$
declare
  v_def text := pg_get_functiondef('public.org_entitlements(uuid)'::regprocedure);
  v_old text := 'and coalesce(auth.role(), '''') <> ''service_role'')';
  v_new text := 'and coalesce(auth.role(), '''') <> ''service_role''
         and coalesce(current_setting(''ostrian.entitlements_internal'', true), '''') <> ''on'')';
begin
  if position('ostrian.entitlements_internal' in v_def) > 0 then
    return; -- já aplicado
  end if;
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'org_entitlements mudou: trava de acesso não encontrada.';
  end if;
  execute replace(v_def, v_old, v_new);
end $$;

create or replace function public.has_module(p_org uuid, p_module_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ent jsonb;
  v_mod jsonb;
begin
  if not public.billing_enforced() then
    return true;
  end if;
  if p_org is null then
    return false;
  end if;

  perform set_config('ostrian.entitlements_internal', 'on', true);
  v_ent := public.org_entitlements(p_org);
  perform set_config('ostrian.entitlements_internal', '', true);

  if v_ent is null or not coalesce((v_ent ->> 'enforced')::boolean, false) or coalesce((v_ent ->> 'legacy')::boolean, false) then
    return true;
  end if;

  select m into v_mod from jsonb_array_elements(v_ent -> 'modules') m where m ->> 'key' = p_module_key limit 1;
  return v_mod is null or coalesce((v_mod ->> 'enabled')::boolean, false);
end;
$$;

notify pgrst, 'reload schema';
