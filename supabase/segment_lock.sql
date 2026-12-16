-- Segmento definitivo por empresa (2026-12-12).
-- O cliente escolhe o segmento uma única vez, no cadastro. Depois só a equipe Unyx muda
-- (admin_set_organization_segment), com registro na auditoria. O modo operacional das
-- regras de operação acompanha sempre o segmento da empresa.

-- ---------------------------------------------------------------- trava
create or replace function public.guard_organization_segment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.segment is distinct from old.segment and not public.is_platform_admin() then
    raise exception 'O segmento da empresa é definido no cadastro e não pode ser alterado. Fale com o suporte Ostrian.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_organizations_segment_guard on public.organizations;
create trigger trg_organizations_segment_guard
before update of segment on public.organizations
for each row execute function public.guard_organization_segment();

-- ---------------------------------------------------------------- modo operacional = segmento
create or replace function public.operational_settings_follow_segment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select o.segment into new.mode from public.organizations o where o.id = new.organization_id;
  return new;
end;
$$;

drop trigger if exists trg_operational_settings_mode on public.operational_settings;
create trigger trg_operational_settings_mode
before insert or update on public.operational_settings
for each row execute function public.operational_settings_follow_segment();

update public.operational_settings s
set mode = o.segment
from public.organizations o
where o.id = s.organization_id and s.mode is distinct from o.segment;

-- ---------------------------------------------------------------- troca pela equipe Unyx
create or replace function public.admin_set_organization_segment(
  p_org uuid,
  p_segment public.business_segment,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old public.business_segment;
  v_name text;
begin
  if not public.is_platform_admin() then raise exception 'Acesso negado.'; end if;

  select segment, coalesce(trade_name, name) into v_old, v_name
  from public.organizations where id = p_org for update;
  if not found then raise exception 'Empresa não encontrada.'; end if;
  if v_old = p_segment then return; end if;

  update public.organizations set segment = p_segment where id = p_org;
  update public.operational_settings set mode = p_segment where organization_id = p_org;

  insert into public.platform_audit_logs (action, entity, details)
  values ('organization_segment_changed', 'organizations',
          jsonb_build_object('organization', v_name, 'organization_id', p_org,
                             'from', v_old, 'to', p_segment,
                             'note', nullif(trim(coalesce(p_note, '')), '')));
end;
$$;

revoke all on function public.admin_set_organization_segment(uuid, public.business_segment, text) from public, anon;
grant execute on function public.admin_set_organization_segment(uuid, public.business_segment, text) to authenticated;
revoke all on function public.guard_organization_segment() from public, anon, authenticated;
revoke all on function public.operational_settings_follow_segment() from public, anon, authenticated;

-- ---------------------------------------------------------------- auditoria mostra a empresa
create or replace function public.admin_platform_audit(p_limit integer default 200)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Acesso negado.'; end if;

  select coalesce(jsonb_agg(t order by t.created_at desc), '[]'::jsonb) into v_result
  from (
    select * from (
      select a.created_at, a.action, coalesce(o.trade_name, o.name) as organization,
             a.new_value as details,
             (select u.email from auth.users u
               where u.id = coalesce(nullif(a.new_value ->> 'by', '')::uuid, pr.reviewed_by)) as actor_email
      from public.audit_logs a
      left join public.organizations o on o.id = a.organization_id
      left join public.payment_requests pr on pr.id = a.entity_id and a.entity_type = 'payment_requests'
      where a.action like 'admin\_%' or a.action in ('payment_approved', 'payment_rejected')
      union all
      select p.created_at, p.action, p.details ->> 'organization', p.details,
             (select u.email from auth.users u where u.id = p.actor)
      from public.platform_audit_logs p
    ) x
    order by created_at desc
    limit greatest(1, least(coalesce(p_limit, 200), 1000))
  ) t;

  return v_result;
end;
$$;
