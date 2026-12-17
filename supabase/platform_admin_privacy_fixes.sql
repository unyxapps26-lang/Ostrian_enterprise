-- Admin da plataforma: correções e privacidade dos clientes (2026-12-17). Idempotente.
-- Depende de platform_admin_suite.sql, admin_tools_hardening.sql e trial_lifecycle.sql.
--
-- 1. admin_extend_trial: só vale para empresa em teste (ou com teste vencido). Antes, usado
--    numa empresa pagante, trocava a assinatura dela para "teste".
-- 2. trial_purge_at(org): data em que a rotina diária vai excluir a empresa, com as mesmas
--    regras de purge_expired_trial_organizations (nula quando a empresa não será excluída).
--    Usada em Empresas, Testes grátis e Visão geral.
-- 3. Financeiro: revenue_12m_cents (últimos 12 meses de verdade; revenue_year_cents é o ano).
-- 4. Privacidade: a equipe Ostrian não vê dados internos das empresas clientes.
--    - Tempo real: sem vendas (quantidade e valores) das empresas.
--    - Ficha da empresa: sem vendas; da lista de usuários só aparecem os responsáveis pela
--      conta (dono e administradores); os demais viram contagem.

-- ---------------------------------------------------------------- 1. estender teste
create or replace function public.admin_extend_trial(p_org uuid, p_days integer, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_status text;
begin
  if not public.is_platform_admin() and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Acesso negado.';
  end if;
  if p_days is null or p_days < 1 or p_days > 365 then
    raise exception 'Informe de 1 a 365 dias.';
  end if;

  select status::text into v_status from public.subscriptions where organization_id = p_org for update;
  if not found then raise exception 'Empresa sem assinatura.'; end if;
  if v_status <> 'trial' then
    raise exception 'Só dá para estender o teste de empresa em teste grátis (esta está como %).', v_status;
  end if;

  update public.subscriptions
  set trial_ends_at = greatest(coalesce(trial_ends_at, now()), now()) + make_interval(days => p_days),
      updated_at = now()
  where organization_id = p_org;

  insert into public.audit_logs (organization_id, action, entity_type, new_value)
  values (p_org, 'admin_trial_extended', 'subscriptions',
          jsonb_build_object('days', p_days, 'note', p_note, 'by', auth.uid()));
end;
$$;

revoke all on function public.admin_extend_trial(uuid, integer, text) from public, anon;
grant execute on function public.admin_extend_trial(uuid, integer, text) to authenticated;

-- ---------------------------------------------------------------- 2. data da exclusão
create or replace function public.trial_purge_at(p_org uuid)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.billing_enforced()
     and s.status = 'trial'
     and s.trial_ends_at is not null
     and (s.legacy_until is null or s.legacy_until < now())
     and not exists (select 1 from public.payment_requests pr
                     where pr.organization_id = s.organization_id and pr.status in ('approved', 'proof_sent'))
    then s.trial_ends_at + interval '14 days'
  end
  from public.subscriptions s
  where s.organization_id = p_org
$$;

revoke all on function public.trial_purge_at(uuid) from public, anon, authenticated;

create or replace function public.admin_list_organizations()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Acesso negado.'; end if;

  select coalesce(jsonb_agg(row_to_json(t) order by t.internal, t.days_to_due nulls last), '[]'::jsonb) into v_result
  from (
    select
      o.id, o.name, o.trade_name, o.document, o.segment, o.created_at,
      b.contact_name, b.phone, b.email as contact_email,
      o.owner_name, o.owner_email,
      o.plan, o.status, o.legacy_until, o.trial_ends_at,
      case when o.status = 'trial' then o.trial_ends_at else o.current_period_end end as due_at,
      ceil(extract(epoch from (
        case when o.status = 'trial' then o.trial_ends_at else o.current_period_end end - now()
      )) / 86400)::integer as days_to_due,
      (select count(*) from public.payment_requests pr
        where pr.organization_id = o.id and pr.status = 'proof_sent') as proofs_waiting,
      o.users, o.branches, o.employees, o.internal, o.phase, o.price_cents, o.last_seen_at, o.paid_ever,
      public.trial_purge_at(o.id) as delete_at
    from public.admin_org_snapshot() o
    left join public.org_billing_profile b on b.organization_id = o.id
  ) t;

  return v_result;
end;
$$;

create or replace function public.admin_platform_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tz constant text := 'America/Sao_Paulo';
  v_month_start timestamptz := date_trunc('month', now() at time zone v_tz) at time zone v_tz;
  v_prev_start timestamptz := (date_trunc('month', now() at time zone v_tz) - interval '1 month') at time zone v_tz;
  v_result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Acesso negado.'; end if;

  with o as (select * from public.admin_org_snapshot() where phase <> 'internal'),
  clients as (select id from o)
  select jsonb_build_object(
    'generated_at', now(),
    'clients_total', (select count(*) from o),
    'phases', (select coalesce(jsonb_object_agg(phase, n), '{}'::jsonb)
               from (select phase, count(*) as n from o group by phase) x),
    'mrr_cents', (select coalesce(sum(price_cents), 0) from o where phase = 'active'),
    'signups_7d', (select count(*) from o where created_at > now() - interval '7 days'),
    'signups_30d', (select count(*) from o where created_at > now() - interval '30 days'),
    'signups_prev_30d', (select count(*) from o
                         where created_at <= now() - interval '30 days' and created_at > now() - interval '60 days'),
    'revenue_month_cents', (select coalesce(sum(amount_cents), 0) from public.payment_requests
                            where status = 'approved' and reviewed_at >= v_month_start
                              and organization_id in (select id from clients)),
    'revenue_prev_month_cents', (select coalesce(sum(amount_cents), 0) from public.payment_requests
                                 where status = 'approved' and reviewed_at >= v_prev_start and reviewed_at < v_month_start
                                   and organization_id in (select id from clients)),
    'proofs_waiting', (select count(*) from public.payment_requests
                       where status = 'proof_sent' and organization_id in (select id from clients)),
    'payments_pending', (select count(*) from public.payment_requests
                         where status = 'pending' and organization_id in (select id from clients)),
    'paid_clients', (select count(*) from o where paid_ever),
    'trials_ever', (select count(*) from o) + (select count(*) from public.deleted_organizations),
    'trials_ending', (select coalesce(jsonb_agg(t order by t.trial_ends_at), '[]'::jsonb) from (
        select id, coalesce(trade_name, name) as name, owner_email, trial_ends_at,
               ceil(extract(epoch from (trial_ends_at - now())) / 86400)::integer as days_left
        from o where phase = 'trial' and trial_ends_at < now() + interval '7 days'
        order by trial_ends_at limit 10) t),
    'attention', (select coalesce(jsonb_agg(t order by t.due_at), '[]'::jsonb) from (
        select id, coalesce(trade_name, name) as name, owner_email, phase,
               case when phase = 'trial_expired' then trial_ends_at else current_period_end end as due_at,
               public.trial_purge_at(id) as delete_at
        from o where phase in ('overdue', 'trial_expired', 'suspended')
        order by due_at limit 10) t),
    'recent_signups', (select coalesce(jsonb_agg(t order by t.created_at desc), '[]'::jsonb) from (
        select id, coalesce(trade_name, name) as name, owner_email, segment, created_at, phase
        from o order by created_at desc limit 8) t)
  ) into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------- 3. financeiro
create or replace function public.admin_platform_finance()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tz constant text := 'America/Sao_Paulo';
  v_result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Acesso negado.'; end if;

  with o as (select * from public.admin_org_snapshot() where phase <> 'internal'),
  approved as (
    select pr.*, (pr.reviewed_at at time zone v_tz) as local_at,
           row_number() over (partition by pr.organization_id order by pr.reviewed_at) as nth
    from public.payment_requests pr
    where pr.status = 'approved' and pr.organization_id in (select id from o)
  ),
  months as (
    select generate_series(
      date_trunc('month', now() at time zone v_tz) - interval '11 months',
      date_trunc('month', now() at time zone v_tz),
      interval '1 month') as m
  )
  select jsonb_build_object(
    'generated_at', now(),
    'mrr_cents', (select coalesce(sum(price_cents), 0) from o where phase = 'active'),
    'active_count', (select count(*) from o where phase = 'active'),
    'revenue_year_cents', (select coalesce(sum(amount_cents), 0) from approved
                           where local_at >= date_trunc('year', now() at time zone v_tz)),
    'revenue_12m_cents', (select coalesce(sum(amount_cents), 0) from approved
                          where reviewed_at > now() - interval '12 months'),
    'revenue_total_cents', (select coalesce(sum(amount_cents), 0) from approved),
    'months', (select jsonb_agg(jsonb_build_object(
                  'month', to_char(m, 'YYYY-MM'),
                  'revenue_cents', (select coalesce(sum(amount_cents), 0) from approved a
                                    where a.local_at >= m and a.local_at < m + interval '1 month'),
                  'payments', (select count(*) from approved a
                               where a.local_at >= m and a.local_at < m + interval '1 month'),
                  'new_paying', (select count(*) from approved a
                                 where a.nth = 1 and a.local_at >= m and a.local_at < m + interval '1 month')
                ) order by m) from months),
    'upcoming', (select coalesce(jsonb_agg(t order by t.due_at), '[]'::jsonb) from (
        select id, coalesce(trade_name, name) as name, plan, price_cents, current_period_end as due_at
        from o where phase = 'active' and current_period_end < now() + interval '30 days'
        order by current_period_end) t),
    'overdue', (select coalesce(jsonb_agg(t order by t.due_at), '[]'::jsonb) from (
        select id, coalesce(trade_name, name) as name, plan, price_cents, current_period_end as due_at,
               floor(extract(epoch from (now() - current_period_end)) / 86400)::integer as days_late
        from o where phase in ('overdue', 'suspended')
        order by current_period_end) t),
    'open_requests', (select coalesce(jsonb_agg(t order by t.created_at desc), '[]'::jsonb) from (
        select pr.id, coalesce(o.trade_name, o.name) as name, pr.plan, pr.amount_cents, pr.status, pr.created_at, pr.proof_sent_at
        from public.payment_requests pr join o on o.id = pr.organization_id
        where pr.status in ('pending', 'proof_sent')) t),
    'recent_payments', (select coalesce(jsonb_agg(t order by t.reviewed_at desc), '[]'::jsonb) from (
        select a.id, coalesce(o.trade_name, o.name) as name, a.plan, a.amount_cents, a.period_days, a.reviewed_at
        from approved a join o on o.id = a.organization_id
        order by a.reviewed_at desc limit 20) t)
  ) into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------- 4. privacidade: tempo real
create or replace function public.admin_platform_live()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Acesso negado.'; end if;

  with clients as (select id, coalesce(trade_name, name) as name from public.admin_org_snapshot() where phase <> 'internal'),
  activity as (
    select up.organization_id, up.auth_user_id,
           max(greatest(se.updated_at, se.refreshed_at at time zone 'UTC', u.last_sign_in_at)) as seen_at
    from public.user_profiles up
    join clients c on c.id = up.organization_id
    left join auth.users u on u.id = up.auth_user_id
    left join auth.sessions se on se.user_id = up.auth_user_id
    group by up.organization_id, up.auth_user_id
  )
  select jsonb_build_object(
    'generated_at', now(),
    'users_15m', (select count(*) from activity where seen_at > now() - interval '15 minutes'),
    'users_60m', (select count(*) from activity where seen_at > now() - interval '60 minutes'),
    'users_24h', (select count(*) from activity where seen_at > now() - interval '24 hours'),
    'orgs_60m', (select count(distinct organization_id) from activity where seen_at > now() - interval '60 minutes'),
    'orgs_24h', (select count(distinct organization_id) from activity where seen_at > now() - interval '24 hours'),
    'active_orgs', (select coalesce(jsonb_agg(t order by t.last_seen_at desc), '[]'::jsonb) from (
        select a.organization_id as id, c.name,
               count(*) filter (where a.seen_at > now() - interval '60 minutes') as users_online,
               max(a.seen_at) as last_seen_at
        from activity a
        join clients c on c.id = a.organization_id
        group by a.organization_id, c.name
        having max(a.seen_at) > now() - interval '24 hours'
        order by max(a.seen_at) desc limit 25) t),
    'events', (select coalesce(jsonb_agg(e order by e.at desc), '[]'::jsonb) from (
        select * from (
          select o.created_at as at, 'signup' as kind, coalesce(o.trade_name, o.name) as organization, null::integer as amount_cents
          from public.organizations o join clients c on c.id = o.id
          union all
          select pr.created_at, 'payment_requested', c.name, pr.amount_cents
          from public.payment_requests pr join clients c on c.id = pr.organization_id
          union all
          select pr.proof_sent_at, 'proof_sent', c.name, pr.amount_cents
          from public.payment_requests pr join clients c on c.id = pr.organization_id where pr.proof_sent_at is not null
          union all
          select pr.reviewed_at, 'payment_' || pr.status, c.name, pr.amount_cents
          from public.payment_requests pr join clients c on c.id = pr.organization_id
          where pr.reviewed_at is not null and pr.status in ('approved', 'rejected')
          union all
          select d.deleted_at, 'org_deleted', d.name, null
          from public.deleted_organizations d
        ) all_events
        where at > now() - interval '30 days'
        order by at desc limit 30) e)
  ) into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------- 4. privacidade: ficha da empresa
create or replace function public.admin_organization_detail(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Acesso negado.'; end if;

  select jsonb_build_object(
    'organization', (select row_to_json(o) from public.admin_org_snapshot() o where o.id = p_org),
    'delete_at', public.trial_purge_at(p_org),
    'billing_profile', (select row_to_json(b) from public.org_billing_profile b where b.organization_id = p_org),
    -- Só quem responde pela conta. Equipe da empresa (gerentes, fiscais, garçons...) vira contagem.
    'users', (select coalesce(jsonb_agg(t order by t.role::text <> 'owner', t.name), '[]'::jsonb) from (
        select up.name, up.email, up.role, up.active, false as staff, u.last_sign_in_at
        from public.user_profiles up
        left join auth.users u on u.id = up.auth_user_id
        where up.organization_id = p_org and up.role in ('owner', 'admin')) t),
    'other_users', (select count(*) from public.user_profiles up
                    where up.organization_id = p_org and up.role not in ('owner', 'admin') and up.active),
    'branches', (select coalesce(jsonb_agg(t order by t.name), '[]'::jsonb) from (
        select name, active from public.branches where organization_id = p_org) t),
    'usage', jsonb_build_object(
      'customers', (select count(*) from public.customers where organization_id = p_org),
      'products', (select count(*) from public.products where organization_id = p_org)
    ),
    'payments', (select coalesce(jsonb_agg(t order by t.created_at desc), '[]'::jsonb) from (
        select id, plan, amount_cents, period_days, status, created_at, proof_sent_at, reviewed_at, review_note
        from public.payment_requests where organization_id = p_org
        order by created_at desc limit 30) t),
    'admin_actions', (select coalesce(jsonb_agg(t order by t.created_at desc), '[]'::jsonb) from (
        select action, new_value, created_at from public.audit_logs
        where organization_id = p_org
          and (action like 'admin\_%' or action in ('payment_approved', 'payment_rejected'))
        order by created_at desc limit 30) t)
  ) into v_result;

  return v_result;
end;
$$;

notify pgrst, 'reload schema';
