-- Emissão fiscal (NFC-e / NFS-e por gateway): base de dados, sem depender do provedor.
-- - products: dados fiscais do item (NCM, CEST, CFOP, origem, CSOSN/CST, alíquota ICMS, PIS/COFINS).
-- - fiscal_settings: emitente por filial (CNPJ, IE, regime, endereço, CSC da NFC-e, série, ambiente, provedor).
--   Cada filial é um emitente; nada de misturar filiais. Só proprietário/administrador lê e altera (tem o CSC).
--   O certificado A1 NÃO fica aqui: vai direto para o gateway; guardamos só a validade para avisar.
-- - fiscal_documents: passa a aceitar 'nfce' e 'nfse' (notas de verdade) e ganha os campos de retorno do gateway.
--   O estado na SEFAZ continua em operation_mode (sefaz_pending / sefaz_authorized / sefaz_rejected).
-- Rodar depois de fiscal_documents_setup.sql. Idempotente.

-- ---------------------------------------------------------------- produto
alter table public.products
  add column if not exists ncm text,
  add column if not exists cest text,
  add column if not exists cfop text,
  add column if not exists tax_origin smallint,
  add column if not exists icms_code text,
  add column if not exists icms_rate numeric(5,2),
  add column if not exists pis_cofins_cst text;

do $$ begin
  alter table public.products drop constraint if exists products_ncm_check;
  alter table public.products add constraint products_ncm_check check (ncm is null or ncm ~ '^\d{8}$') not valid;
  alter table public.products drop constraint if exists products_cest_check;
  alter table public.products add constraint products_cest_check check (cest is null or cest ~ '^\d{7}$') not valid;
  alter table public.products drop constraint if exists products_cfop_check;
  alter table public.products add constraint products_cfop_check check (cfop is null or cfop ~ '^[1-7]\d{3}$') not valid;
  alter table public.products drop constraint if exists products_tax_origin_check;
  alter table public.products add constraint products_tax_origin_check check (tax_origin is null or tax_origin between 0 and 8) not valid;
  alter table public.products drop constraint if exists products_icms_code_check;
  alter table public.products add constraint products_icms_code_check check (icms_code is null or icms_code ~ '^\d{2,3}$') not valid;
  alter table public.products drop constraint if exists products_icms_rate_check;
  alter table public.products add constraint products_icms_rate_check check (icms_rate is null or (icms_rate >= 0 and icms_rate <= 100)) not valid;
  alter table public.products drop constraint if exists products_pis_cofins_cst_check;
  alter table public.products add constraint products_pis_cofins_cst_check check (pis_cofins_cst is null or pis_cofins_cst ~ '^\d{2}$') not valid;
end $$;

-- ---------------------------------------------------------------- emitente por filial
create table if not exists public.fiscal_settings (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations(id) on delete cascade,
  branch_id              uuid not null references public.branches(id) on delete cascade,
  cnpj                   text,
  state_registration     text,
  municipal_registration text,
  legal_name             text,
  trade_name             text,
  -- simples (CRT 1), simples_excesso (CRT 2), normal (CRT 3), mei (CRT 4)
  tax_regime             text not null default 'simples',
  postal_code            text,
  street                 text,
  street_number          text,
  district               text,
  city                   text,
  state                  text,
  ibge_city_code         text,
  phone                  text,
  environment            text not null default 'homologacao',
  nfce_series            integer not null default 1,
  nfce_next_number       bigint not null default 1,
  csc_id                 text,
  csc_token              text,
  default_cfop           text not null default '5102',
  provider               text not null default 'none',
  provider_company_id    text,
  certificate_expires_at date,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  updated_by             uuid references public.user_profiles(id) on delete set null,
  unique (branch_id)
);

do $$ begin
  alter table public.fiscal_settings drop constraint if exists fiscal_settings_regime_check;
  alter table public.fiscal_settings add constraint fiscal_settings_regime_check
    check (tax_regime in ('simples', 'simples_excesso', 'normal', 'mei'));
  alter table public.fiscal_settings drop constraint if exists fiscal_settings_environment_check;
  alter table public.fiscal_settings add constraint fiscal_settings_environment_check
    check (environment in ('homologacao', 'producao'));
  alter table public.fiscal_settings drop constraint if exists fiscal_settings_provider_check;
  alter table public.fiscal_settings add constraint fiscal_settings_provider_check
    check (provider in ('none', 'enotas', 'focusnfe', 'plugnotas', 'nuvemfiscal'));
  alter table public.fiscal_settings drop constraint if exists fiscal_settings_cnpj_check;
  alter table public.fiscal_settings add constraint fiscal_settings_cnpj_check check (cnpj is null or cnpj ~ '^\d{14}$');
  alter table public.fiscal_settings drop constraint if exists fiscal_settings_state_check;
  alter table public.fiscal_settings add constraint fiscal_settings_state_check check (state is null or state ~ '^[A-Z]{2}$');
  alter table public.fiscal_settings drop constraint if exists fiscal_settings_ibge_check;
  alter table public.fiscal_settings add constraint fiscal_settings_ibge_check check (ibge_city_code is null or ibge_city_code ~ '^\d{7}$');
  alter table public.fiscal_settings drop constraint if exists fiscal_settings_cfop_check;
  alter table public.fiscal_settings add constraint fiscal_settings_cfop_check check (default_cfop ~ '^5\d{3}$');
  alter table public.fiscal_settings drop constraint if exists fiscal_settings_series_check;
  alter table public.fiscal_settings add constraint fiscal_settings_series_check
    check (nfce_series between 0 and 999 and nfce_next_number >= 1);
end $$;

create index if not exists idx_fiscal_settings_org on public.fiscal_settings(organization_id);

-- A filial precisa ser da mesma organização.
create or replace function public.fiscal_settings_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from branches where id = new.branch_id and organization_id = new.organization_id) then
    raise exception 'Filial não encontrada.';
  end if;
  new.updated_at := now();
  new.updated_by := public.current_profile_id();
  new.cnpj := nullif(regexp_replace(coalesce(new.cnpj, ''), '\D', '', 'g'), '');
  new.postal_code := nullif(regexp_replace(coalesce(new.postal_code, ''), '\D', '', 'g'), '');
  new.state := nullif(upper(btrim(coalesce(new.state, ''))), '');
  return new;
end;
$$;
drop trigger if exists fiscal_settings_guard on public.fiscal_settings;
create trigger fiscal_settings_guard before insert or update on public.fiscal_settings
for each row execute function public.fiscal_settings_guard();

alter table public.fiscal_settings enable row level security;
drop policy if exists fiscal_settings_admin on public.fiscal_settings;
create policy fiscal_settings_admin on public.fiscal_settings for all to authenticated
  using (organization_id = public.current_organization_id() and public.current_user_role() in ('owner', 'admin'))
  with check (organization_id = public.current_organization_id() and public.current_user_role() in ('owner', 'admin'));
revoke all on public.fiscal_settings from anon;
grant select, insert, update, delete on public.fiscal_settings to authenticated;

-- Situação da filial sem expor o CSC: quem opera o caixa só precisa saber se dá para emitir.
create or replace function public.fiscal_branch_status(p_branch uuid)
returns table (configured boolean, environment text, provider text, missing text[])
language plpgsql stable security definer set search_path = public as $$
declare s public.fiscal_settings; v_missing text[] := '{}';
begin
  if not exists (select 1 from branches where id = p_branch and organization_id = public.current_organization_id()) then
    raise exception 'Filial não encontrada.';
  end if;
  select * into s from fiscal_settings where branch_id = p_branch;
  if s.id is null then
    return query select false, 'homologacao'::text, 'none'::text, array['configuração fiscal da filial']::text[];
    return;
  end if;
  if s.cnpj is null then v_missing := v_missing || 'CNPJ'; end if;
  if nullif(btrim(s.state_registration), '') is null then v_missing := v_missing || 'inscrição estadual'; end if;
  if nullif(btrim(s.legal_name), '') is null then v_missing := v_missing || 'razão social'; end if;
  if s.postal_code is null or nullif(btrim(s.street), '') is null or nullif(btrim(s.street_number), '') is null
     or nullif(btrim(s.district), '') is null or nullif(btrim(s.city), '') is null or s.state is null
     or s.ibge_city_code is null then
    v_missing := v_missing || 'endereço completo';
  end if;
  if nullif(btrim(s.csc_id), '') is null or nullif(btrim(s.csc_token), '') is null then v_missing := v_missing || 'CSC da NFC-e'; end if;
  if s.provider = 'none' then v_missing := v_missing || 'provedor de emissão'; end if;
  if s.provider <> 'none' and nullif(btrim(s.provider_company_id), '') is null then
    v_missing := v_missing || 'cadastro da empresa no provedor';
  end if;
  return query select cardinality(v_missing) = 0, s.environment, s.provider, v_missing;
end;
$$;
revoke all on function public.fiscal_branch_status(uuid) from public, anon;
grant execute on function public.fiscal_branch_status(uuid) to authenticated;

-- ---------------------------------------------------------------- documentos fiscais
alter table public.fiscal_documents
  add column if not exists environment text,
  add column if not exists access_key text,
  add column if not exists provider text,
  add column if not exists gateway_id text,
  add column if not exists gateway_status text,
  add column if not exists danfe_url text,
  add column if not exists xml_url text;

do $$ begin
  alter table public.fiscal_document_counters drop constraint if exists fiscal_document_counters_doc_type_check;
  alter table public.fiscal_document_counters add constraint fiscal_document_counters_doc_type_check
    check (doc_type in ('internal_coupon', 'nfce_draft', 'nfce', 'nfse'));
  alter table public.fiscal_documents drop constraint if exists fiscal_documents_doc_type_check;
  alter table public.fiscal_documents add constraint fiscal_documents_doc_type_check
    check (doc_type in ('internal_coupon', 'nfce_draft', 'nfce', 'nfse'));
  alter table public.fiscal_documents drop constraint if exists fiscal_documents_environment_check;
  alter table public.fiscal_documents add constraint fiscal_documents_environment_check
    check (environment is null or environment in ('homologacao', 'producao'));
  alter table public.fiscal_documents drop constraint if exists fiscal_documents_access_key_check;
  alter table public.fiscal_documents add constraint fiscal_documents_access_key_check
    check (access_key is null or access_key ~ '^\d{44}$');
end $$;

create unique index if not exists idx_fiscal_documents_gateway
  on public.fiscal_documents(provider, gateway_id) where gateway_id is not null;

notify pgrst, 'reload schema';
