-- Comprovante do Pix do pedido de casa: o cliente anexa a foto/PDF no cardápio e a loja vê no PDV.
-- - bucket privado home-order-receipts (até 5 MB, imagem ou PDF), pasta = id do pedido;
-- - o cliente (sem login) só envia para pedido Pix dele, recente e ainda aberto, no máximo 3 arquivos;
-- - só a equipe da filial do pedido abre o arquivo (link temporário);
-- - public_attach_home_receipt grava no pedido; public_home_order passa a dizer se já tem comprovante.
-- Rodar depois de restaurant_home_orders.sql. Idempotente.

alter table public.restaurant_online_orders add column if not exists receipt_path text;
alter table public.restaurant_online_orders add column if not exists receipt_at timestamptz;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('home-order-receipts', 'home-order-receipts', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Pedido dono da pasta do arquivo ("<id do pedido>/arquivo").
create or replace function public.home_receipt_order(p_name text)
returns uuid
language sql immutable
as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(p_name, '/', 1)::uuid end;
$$;

create or replace function public.home_receipt_upload_ok(p_name text)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare v_id uuid := public.home_receipt_order(p_name);
begin
  if v_id is null or p_name !~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$' then return false; end if;
  if not exists (select 1 from restaurant_online_orders
                  where id = v_id and channel <> 'table' and payment = 'pix'
                    and status in ('pending', 'accepted') and created_at > now() - interval '2 days') then
    return false;
  end if;
  return (select count(*) from storage.objects where bucket_id = 'home-order-receipts' and name like v_id::text || '/%') < 3;
end;
$$;

create or replace function public.home_receipt_staff_ok(p_name text)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare v_branch uuid; v_org uuid;
begin
  select branch_id, organization_id into v_branch, v_org
    from restaurant_online_orders where id = public.home_receipt_order(p_name);
  return v_branch is not null
     and v_org = public.current_organization_id()
     and public.can_read_branch(v_branch)
     and (public.has_permission('pos_sell') or public.has_permission('pos_tables'));
end;
$$;

drop policy if exists "home_receipts_insert" on storage.objects;
create policy "home_receipts_insert" on storage.objects for insert to anon, authenticated
with check (bucket_id = 'home-order-receipts' and public.home_receipt_upload_ok(name));

drop policy if exists "home_receipts_select" on storage.objects;
create policy "home_receipts_select" on storage.objects for select to authenticated
using (bucket_id = 'home-order-receipts' and public.home_receipt_staff_ok(name));

-- O cliente avisa o pedido de que o arquivo subiu.
create or replace function public.public_attach_home_receipt(p_id uuid, p_path text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if p_path is null or public.home_receipt_order(p_path) is distinct from p_id then
    raise exception 'Comprovante inválido.';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'home-order-receipts' and name = p_path) then
    raise exception 'O arquivo do comprovante não chegou. Tente de novo.';
  end if;
  update restaurant_online_orders set receipt_path = p_path, receipt_at = now()
   where id = p_id and channel <> 'table' and payment = 'pix' and created_at > now() - interval '2 days';
  if not found then raise exception 'Pedido não encontrado.'; end if;
end;
$$;

revoke all on function public.public_attach_home_receipt(uuid, text) from public;
grant execute on function public.public_attach_home_receipt(uuid, text) to anon, authenticated;
revoke all on function public.home_receipt_upload_ok(text) from public;
revoke all on function public.home_receipt_staff_ok(text) from public;
grant execute on function public.home_receipt_upload_ok(text) to anon, authenticated;
grant execute on function public.home_receipt_staff_ok(text) to authenticated;

-- Acompanhamento do cliente: mostra que o comprovante já foi enviado.
do $$
declare
  v_def text := pg_get_functiondef('public.public_home_order(uuid)'::regprocedure);
  v_old text := '''paid'', coalesce(v_paid, false),';
begin
  if position('''receipt''' in v_def) > 0 then return; end if;
  if position(v_old in v_def) = 0 then raise exception 'public_home_order mudou: campo paid não encontrado.'; end if;
  execute replace(v_def, v_old, v_old || ' ''receipt'', r.receipt_at is not null,');
end;
$$;

notify pgrst, 'reload schema';
