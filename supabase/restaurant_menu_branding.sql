-- Identidade do cardápio digital: logo, foto de capa, frase e tema de cores da casa (restaurante, pizzaria...).
-- - organizations.menu_logo_url / menu_cover_url / menu_tagline / menu_theme;
-- - save_menu_branding: dono/gerente (permissão pos_products) salva;
-- - public_menu passa a devolver logo, cover, tagline e theme.
-- As imagens ficam no bucket público product-images, na pasta da empresa (mesmas regras das fotos dos pratos).
-- Rodar depois de restaurant_online_orders.sql. Idempotente.

alter table public.organizations add column if not exists menu_logo_url text;
alter table public.organizations add column if not exists menu_cover_url text;
alter table public.organizations add column if not exists menu_tagline text;
alter table public.organizations add column if not exists menu_theme text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'organizations_menu_tagline_check') then
    alter table public.organizations add constraint organizations_menu_tagline_check
      check (menu_tagline is null or length(menu_tagline) <= 120);
  end if;
end;
$$;

drop function if exists public.save_menu_branding(text, text, text);
create or replace function public.save_menu_branding(p_logo_url text, p_cover_url text, p_tagline text, p_theme text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_org uuid := public.current_organization_id();
        v_prefix text;
begin
  if v_org is null or not public.has_permission('pos_products') then
    raise exception 'Sem permissão para alterar o cardápio.';
  end if;
  -- Só aceita imagens do próprio bucket/pasta da empresa.
  v_prefix := '/storage/v1/object/public/product-images/' || v_org::text || '/';
  if nullif(btrim(p_logo_url), '') is not null and position(v_prefix in p_logo_url) = 0 then
    raise exception 'Logo inválido.';
  end if;
  if nullif(btrim(p_cover_url), '') is not null and position(v_prefix in p_cover_url) = 0 then
    raise exception 'Foto de capa inválida.';
  end if;
  if length(btrim(coalesce(p_tagline, ''))) > 120 then raise exception 'Frase muito longa (máximo 120 caracteres).'; end if;
  if p_theme is not null and p_theme !~ '^[a-z]{2,20}$' then raise exception 'Tema inválido.'; end if;

  update organizations
     set menu_logo_url = nullif(btrim(p_logo_url), ''),
         menu_cover_url = nullif(btrim(p_cover_url), ''),
         menu_tagline = nullif(btrim(p_tagline), ''),
         menu_theme = p_theme
   where id = v_org;
end;
$$;

revoke all on function public.save_menu_branding(text, text, text, text) from public, anon;
grant execute on function public.save_menu_branding(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------- cardápio público com a identidade da casa
create or replace function public.public_menu(p_org uuid, p_branch uuid default null, p_table uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_org record; v_branch_id uuid := p_branch; v_branch text; v_table text; v_mode text := 'off';
        q_org uuid; q_branch uuid;
        v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select id, coalesce(nullif(btrim(trade_name), ''), name) as name, segment,
         menu_logo_url, menu_cover_url, menu_tagline, menu_theme into v_org
    from organizations where id = p_org;
  if v_org.id is null or v_org.segment <> 'restaurant' then return null; end if;
  if p_table is not null then
    select t.label, t.branch_id, t.org_id, t.mode into v_table, q_branch, q_org, v_mode
      from public.restaurant_qr_table(p_table) t;
    if v_table is not null and q_org = p_org then
      v_branch_id := q_branch;
    else
      v_table := null; v_mode := 'off';
    end if;
  end if;
  if v_branch_id is not null then
    select name into v_branch from branches where id = v_branch_id and organization_id = p_org and active;
  end if;
  return jsonb_build_object(
    'store', v_org.name,
    'branch', v_branch,
    'logo', v_org.menu_logo_url,
    'cover', v_org.menu_cover_url,
    'tagline', v_org.menu_tagline,
    'theme', v_org.menu_theme,
    'table', v_table,
    'ordering', v_table is not null and coalesce(v_mode, 'off') <> 'off',
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'description', p.description, 'price', p.price,
               'section', coalesce(c.name, nullif(btrim(p.category), ''), 'Outros'),
               'section_sort', coalesce(c.sort_order, 0), 'sort', p.menu_sort,
               'image_url', p.image_url, 'sold_out', p.sold_out_on is not distinct from v_today,
               'options', coalesce(p.option_groups, '[]'::jsonb))
             order by coalesce(c.sort_order, 0), coalesce(c.name, p.category), p.menu_sort, p.name)
        from products p
        left join product_categories c on c.id = p.category_id
       where p.organization_id = p_org and p.active and p.menu_item is not false and p.price > 0
         and p.show_online and coalesce(c.show_online, true)
         and (p.branch_id is null or v_branch_id is null or p.branch_id = v_branch_id)
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.public_menu(uuid, uuid, uuid) from public;
grant execute on function public.public_menu(uuid, uuid, uuid) to anon, authenticated;
