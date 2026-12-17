-- Cadastro completo de fornecedores (fase 1).
-- suppliers ganha identificação, endereço, contatos, classificação, comercial, fiscal e controle operacional;
-- dados bancários ficam em supplier_finance (só quem vê o Financeiro); avaliações em supplier_evaluations;
-- toda alteração vira histórico (supplier_history) e auditoria (audit_logs).
-- Fornecedor bloqueado ou sem "permitir compras" não recebe pedido de compra.
-- Pode rodar mais de uma vez.

-- ---------------------------------------------------------------- colunas novas
alter table public.suppliers
  add column if not exists code integer,
  add column if not exists person_type text not null default 'pj',
  add column if not exists legal_name text,
  add column if not exists state_registration text,
  add column if not exists ie_indicator text,
  add column if not exists municipal_registration text,
  add column if not exists founded_on date,
  add column if not exists birth_date date,
  add column if not exists origin text not null default 'manual',
  add column if not exists created_by uuid,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists updated_by uuid,
  -- endereço
  add column if not exists postal_code text,
  add column if not exists address_line text,
  add column if not exists address_number text,
  add column if not exists complement text,
  add column if not exists neighborhood text,
  add column if not exists city text,
  add column if not exists state text,
  add column if not exists country text not null default 'Brasil',
  add column if not exists ibge_code text,
  -- contatos
  add column if not exists contact_role text,
  add column if not exists sales_rep text,
  add column if not exists phone2 text,
  add column if not exists whatsapp text,
  add column if not exists email_financial text,
  add column if not exists email_orders text,
  add column if not exists email_invoices text,
  add column if not exists website text,
  -- classificação
  add column if not exists category text,
  add column if not exists supply_types text[] not null default '{}',
  add column if not exists exclusive boolean not null default false,
  add column if not exists international boolean not null default false,
  add column if not exists service_region text,
  add column if not exists brands text,
  add column if not exists tags text[] not null default '{}',
  -- comercial
  add column if not exists payment_terms text,
  add column if not exists payment_methods text[] not null default '{}',
  add column if not exists payment_days integer,
  add column if not exists lead_time_days integer,
  add column if not exists min_order numeric(14,2),
  add column if not exists free_freight_from numeric(14,2),
  add column if not exists freight_policy text,
  add column if not exists delivery_days text[] not null default '{}',
  add column if not exists receiving_hours text,
  add column if not exists discount_notes text,
  add column if not exists return_policy text,
  add column if not exists commercial_notes text,
  -- fiscal
  add column if not exists tax_regime text,
  add column if not exists crt text,
  add column if not exists cnae_main text,
  add column if not exists cnaes_secondary text,
  add column if not exists fiscal_notes text,
  -- controle operacional
  add column if not exists status text not null default 'active',
  add column if not exists status_reason text,
  add column if not exists status_changed_at timestamptz,
  add column if not exists approved_by uuid,
  add column if not exists approved_at timestamptz,
  add column if not exists preferred boolean not null default false,
  add column if not exists homologated boolean not null default false,
  add column if not exists strategic boolean not null default false,
  add column if not exists temporary boolean not null default false,
  add column if not exists requires_approval boolean not null default false,
  add column if not exists allow_purchases boolean not null default true;

-- situação a partir do "ativo" de quem já existia
update public.suppliers set status = case when active then 'active' else 'inactive' end
 where status = 'active' and active = false;
-- quem já estava inativo precisa de um motivo (a regra nova exige ao gravar)
update public.suppliers set status_reason = 'Inativado antes do cadastro completo'
 where status in ('inactive', 'blocked') and nullif(btrim(status_reason), '') is null;

do $$
begin
  alter table public.suppliers drop constraint if exists suppliers_person_type_check;
  alter table public.suppliers add constraint suppliers_person_type_check check (person_type in ('pj', 'pf'));
  alter table public.suppliers drop constraint if exists suppliers_status_check;
  alter table public.suppliers add constraint suppliers_status_check check (status in ('active', 'inactive', 'blocked', 'review'));
  alter table public.suppliers drop constraint if exists suppliers_ie_indicator_check;
  alter table public.suppliers add constraint suppliers_ie_indicator_check
    check (ie_indicator is null or ie_indicator in ('contribuinte', 'isento', 'nao_contribuinte'));
  alter table public.suppliers drop constraint if exists suppliers_tax_regime_check;
  alter table public.suppliers add constraint suppliers_tax_regime_check
    check (tax_regime is null or tax_regime in ('simples', 'mei', 'presumido', 'real', 'outro'));
  alter table public.suppliers drop constraint if exists suppliers_freight_policy_check;
  alter table public.suppliers add constraint suppliers_freight_policy_check
    check (freight_policy is null or freight_policy in ('cif', 'fob', 'outro'));
  alter table public.suppliers drop constraint if exists suppliers_status_reason_check;
  alter table public.suppliers add constraint suppliers_status_reason_check
    check (status in ('active', 'review') or nullif(btrim(status_reason), '') is not null) not valid;
end $$;

-- código interno sequencial por empresa (os antigos na ordem de cadastro)
with numbered as (
  select id, row_number() over (partition by organization_id order by created_at, id) as n
    from public.suppliers where code is null
)
update public.suppliers s
   set code = n + coalesce((select max(code) from public.suppliers x where x.organization_id = s.organization_id), 0)
  from numbered where numbered.id = s.id;

create unique index if not exists suppliers_org_code_key on public.suppliers (organization_id, code);
-- mesmo CPF/CNPJ duas vezes na empresa não
create unique index if not exists suppliers_org_document_key on public.suppliers (organization_id, (regexp_replace(document, '\D', '', 'g')))
  where nullif(regexp_replace(coalesce(document, ''), '\D', '', 'g'), '') is not null;

-- ---------------------------------------------------------------- antes de gravar
create or replace function public.suppliers_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.code is null then
      perform pg_advisory_xact_lock(hashtext('suppliers_code:' || new.organization_id::text));
      select coalesce(max(code), 0) + 1 into new.code from public.suppliers where organization_id = new.organization_id;
    end if;
    new.created_by := coalesce(new.created_by, public.current_profile_id());
    if new.status is null or (new.status = 'active' and new.active = false) then
      new.status := case when coalesce(new.active, true) then 'active' else 'inactive' end;
    end if;
    if new.status <> 'active' then new.status_changed_at := now(); end if;
  else
    new.code := old.code;
    new.created_by := old.created_by;
    -- tela antiga que só mexe em "ativo"
    if new.status is not distinct from old.status and new.active is distinct from old.active then
      new.status := case when new.active then 'active' else 'inactive' end;
      if new.status = 'inactive' and nullif(btrim(new.status_reason), '') is null then
        new.status_reason := 'Inativado no cadastro';
      end if;
    end if;
    if new.status is distinct from old.status then
      new.status_changed_at := now();
      if old.status = 'review' and new.status = 'active' then
        new.approved_by := public.current_profile_id();
        new.approved_at := now();
      end if;
      if new.status = 'active' then new.status_reason := null; end if;
    end if;
  end if;
  if new.status in ('inactive', 'blocked') and nullif(btrim(new.status_reason), '') is null then
    raise exception 'Informe o motivo para % o fornecedor.', case new.status when 'blocked' then 'bloquear' else 'inativar' end;
  end if;
  new.active := new.status = 'active';
  new.updated_at := now();
  new.updated_by := public.current_profile_id();
  return new;
end $$;

drop trigger if exists suppliers_before_write on public.suppliers;
create trigger suppliers_before_write before insert or update on public.suppliers
  for each row execute function public.suppliers_before_write();

-- ---------------------------------------------------------------- dados bancários (acesso restrito)
create table if not exists public.supplier_finance (
  supplier_id uuid primary key references public.suppliers(id) on delete cascade,
  organization_id uuid not null default public.current_organization_id() references public.organizations(id) on delete cascade,
  bank_name text,
  bank_code text,
  agency text,
  agency_digit text,
  account text,
  account_digit text,
  account_type text check (account_type is null or account_type in ('corrente', 'poupanca', 'pagamento')),
  holder_name text,
  holder_document text,
  pix_key text,
  pix_key_type text check (pix_key_type is null or pix_key_type in ('cnpj', 'cpf', 'email', 'telefone', 'aleatoria')),
  payment_condition text,
  credit_limit numeric(14,2) check (credit_limit is null or credit_limit >= 0),
  max_payment_days integer check (max_payment_days is null or max_payment_days >= 0),
  financial_notes text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.supplier_finance enable row level security;
drop policy if exists supplier_finance_all on public.supplier_finance;
create policy supplier_finance_all on public.supplier_finance for all to authenticated
  using (organization_id = public.current_organization_id() and public.has_permission('pos_sales'))
  with check (organization_id = public.current_organization_id() and public.has_permission('pos_sales'));

-- ---------------------------------------------------------------- avaliações e ocorrências
create table if not exists public.supplier_evaluations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_organization_id() references public.organizations(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  purchase_order_id uuid references public.purchase_orders(id) on delete set null,
  kind text not null default 'evaluation' check (kind in ('evaluation', 'occurrence')),
  quality smallint check (quality between 1 and 5),
  punctuality smallint check (punctuality between 1 and 5),
  price smallint check (price between 1 and 5),
  service smallint check (service between 1 and 5),
  notes text,
  created_by uuid default public.current_profile_id(),
  created_by_name text,
  created_at timestamptz not null default now(),
  check (kind = 'occurrence' and nullif(btrim(notes), '') is not null
         or kind = 'evaluation' and quality is not null and punctuality is not null and price is not null and service is not null)
);
create index if not exists supplier_evaluations_supplier_idx on public.supplier_evaluations (supplier_id, created_at desc);
alter table public.supplier_evaluations enable row level security;
drop policy if exists supplier_evaluations_all on public.supplier_evaluations;
create policy supplier_evaluations_all on public.supplier_evaluations for all to authenticated
  using (organization_id = public.current_organization_id() and public.has_permission('pos_products'))
  with check (organization_id = public.current_organization_id() and public.has_permission('pos_products'));

create or replace function public.supplier_evaluations_fill()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.created_by := public.current_profile_id();
  select name into new.created_by_name from public.user_profiles where id = new.created_by;
  return new;
end $$;
drop trigger if exists supplier_evaluations_fill on public.supplier_evaluations;
create trigger supplier_evaluations_fill before insert on public.supplier_evaluations
  for each row execute function public.supplier_evaluations_fill();

-- ---------------------------------------------------------------- histórico de alterações
create table if not exists public.supplier_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supplier_id uuid not null,
  action text not null,
  changes jsonb not null default '{}'::jsonb,
  reason text,
  user_id uuid,
  user_name text,
  created_at timestamptz not null default now()
);
create index if not exists supplier_history_supplier_idx on public.supplier_history (supplier_id, created_at desc);
alter table public.supplier_history enable row level security;
drop policy if exists supplier_history_read on public.supplier_history;
create policy supplier_history_read on public.supplier_history for select to authenticated
  using (organization_id = public.current_organization_id() and public.has_permission('pos_products'));

create or replace function public.suppliers_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb; v_new jsonb; v_changes jsonb := '{}'::jsonb; k text;
  v_user uuid := public.current_profile_id(); v_name text; v_action text; v_reason text;
  v_org uuid; v_id uuid;
  v_skip text[] := array['updated_at', 'updated_by', 'active', 'status_changed_at', 'approved_by', 'approved_at'];
begin
  select name into v_name from public.user_profiles where id = v_user;
  if tg_op = 'DELETE' then
    v_old := to_jsonb(old); v_org := old.organization_id; v_id := old.id; v_action := 'Excluído';
    v_changes := jsonb_build_object('name', jsonb_build_object('old', old.name, 'new', null));
  elsif tg_op = 'INSERT' then
    v_org := new.organization_id; v_id := new.id; v_action := 'Cadastrado';
    v_changes := jsonb_build_object('name', jsonb_build_object('old', null, 'new', new.name));
  else
    v_old := to_jsonb(old); v_new := to_jsonb(new); v_org := new.organization_id; v_id := new.id;
    for k in select jsonb_object_keys(v_new) loop
      if k <> all(v_skip) and v_new->k is distinct from v_old->k then
        v_changes := v_changes || jsonb_build_object(k, jsonb_build_object('old', v_old->k, 'new', v_new->k));
      end if;
    end loop;
    if v_changes = '{}'::jsonb then return new; end if;
    v_action := case
      when new.status is distinct from old.status then
        case new.status when 'blocked' then 'Bloqueado' when 'inactive' then 'Inativado'
                        when 'review' then 'Enviado para análise'
                        else case when old.status = 'review' then 'Aprovado' else 'Reativado' end end
      else 'Alterado' end;
    if new.status is distinct from old.status then v_reason := new.status_reason; end if;
  end if;

  insert into public.supplier_history (organization_id, supplier_id, action, changes, reason, user_id, user_name)
  values (v_org, v_id, v_action, v_changes, v_reason, v_user, v_name);
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, old_value, new_value)
  values (v_org, v_user, 'supplier_' || lower(tg_op), 'suppliers', v_id,
          case when tg_op <> 'INSERT' then v_old end, case when tg_op <> 'DELETE' then coalesce(v_new, to_jsonb(new)) end);
  return coalesce(new, old);
end $$;

drop trigger if exists suppliers_log on public.suppliers;
create trigger suppliers_log after insert or update or delete on public.suppliers
  for each row execute function public.suppliers_log();

-- Dados bancários: registra quem mudou e quais campos, sem guardar os valores no histórico.
create or replace function public.supplier_finance_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
        v_new jsonb := to_jsonb(new); k text; v_fields text[] := '{}';
        v_user uuid := public.current_profile_id(); v_name text;
begin
  new.updated_at := now();
  new.updated_by := v_user;
  for k in select jsonb_object_keys(v_new) loop
    if k not in ('updated_at', 'updated_by', 'organization_id', 'supplier_id')
       and v_new->k is distinct from v_old->k and not (tg_op = 'INSERT' and v_new->k = 'null'::jsonb) then
      v_fields := v_fields || k;
    end if;
  end loop;
  if array_length(v_fields, 1) is null then return new; end if;
  select name into v_name from public.user_profiles where id = v_user;
  insert into public.supplier_history (organization_id, supplier_id, action, changes, user_id, user_name)
  values (new.organization_id, new.supplier_id, 'Dados bancários alterados', jsonb_build_object('fields', to_jsonb(v_fields)), v_user, v_name);
  return new;
end $$;
drop trigger if exists supplier_finance_log on public.supplier_finance;
create trigger supplier_finance_log before insert or update on public.supplier_finance
  for each row execute function public.supplier_finance_log();

-- ---------------------------------------------------------------- compras: fornecedor bloqueado não recebe pedido
create or replace function public.purchase_orders_supplier_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare s record;
begin
  if tg_op = 'UPDATE' and new.supplier_id is not distinct from old.supplier_id then return new; end if;
  select name, status, allow_purchases into s from public.suppliers where id = new.supplier_id;
  if s.status = 'blocked' then raise exception 'O fornecedor % está bloqueado para compras.', s.name; end if;
  if s.status = 'inactive' then raise exception 'O fornecedor % está inativo.', s.name; end if;
  if not s.allow_purchases then raise exception 'O cadastro de % não permite compras.', s.name; end if;
  return new;
end $$;
drop trigger if exists purchase_orders_supplier_guard on public.purchase_orders;
create trigger purchase_orders_supplier_guard before insert or update on public.purchase_orders
  for each row execute function public.purchase_orders_supplier_guard();

notify pgrst, 'reload schema';
