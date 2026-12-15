-- Cardápio do restaurante + dividir, juntar e transferir comandas.
-- - products.sold_out_on: "Esgotado hoje" (sai da comanda só no dia, sem desativar o produto);
-- - products.menu_sort / product_categories.sort_order: ordem do cardápio na comanda;
-- - products.image_url: foto do prato (bucket público product-images, pasta da empresa);
-- - move_table_order_items: transfere itens para outra comanda (juntar mesas, item na mesa errada);
-- - split_table_order: separa itens numa comanda nova para pagar à parte.
-- Rodar depois de restaurant_waiter_access.sql. Idempotente.

alter table public.products add column if not exists sold_out_on date;
alter table public.products add column if not exists menu_sort integer not null default 0;
alter table public.products add column if not exists image_url text;
alter table public.product_categories add column if not exists sort_order integer not null default 0;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'products_image_url_check') then
    alter table public.products add constraint products_image_url_check
      check (image_url is null or length(image_url) <= 500);
  end if;
end;
$$;

-- ---------------------------------------------------------------- fotos dos pratos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "product_images_insert" on storage.objects;
create policy "product_images_insert" on storage.objects for insert to authenticated
with check (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_organization_id()::text
  and public.has_permission('pos_products')
);

drop policy if exists "product_images_update" on storage.objects;
create policy "product_images_update" on storage.objects for update to authenticated
using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_organization_id()::text
  and public.has_permission('pos_products')
);

drop policy if exists "product_images_delete" on storage.objects;
create policy "product_images_delete" on storage.objects for delete to authenticated
using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_organization_id()::text
  and public.has_permission('pos_products')
);

-- ---------------------------------------------------------------- esgotado hoje não entra na comanda
do $$
declare
  def text;
  changed text;
  old_text text := 'if p.id is null then raise exception ''Produto não encontrado, inativo ou fora do cardápio.''; end if;';
  new_text text := 'if p.id is null then raise exception ''Produto não encontrado, inativo ou fora do cardápio.''; end if;
    if exists (select 1 from products sx where sx.id = p.id
                and sx.sold_out_on = (now() at time zone ''America/Sao_Paulo'')::date) then
      raise exception ''% está esgotado hoje.'', p.name;
    end if;';
begin
  def := pg_get_functiondef('public.add_table_order_items(uuid, jsonb)'::regprocedure);
  if position('esgotado hoje' in def) > 0 then
    return; -- já aplicado
  end if;
  changed := replace(def, old_text, new_text);
  if changed = def then
    raise exception 'Não achei a checagem do produto em add_table_order_items: confira a função antes de rodar.';
  end if;
  execute changed;
end;
$$;

-- ---------------------------------------------------------------- transferir / juntar
-- Leva itens (não cancelados) para a comanda de destino. A comanda de origem que ficar
-- sem itens é encerrada como "juntada". Itens já na cozinha mantêm a situação.
create or replace function public.move_table_order_items(p_items uuid[], p_target uuid)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  t record; v_target_label text; v_sources uuid[]; v_src uuid; v_moved integer;
begin
  if p_items is null or cardinality(p_items) = 0 then raise exception 'Escolha os itens.'; end if;
  if cardinality(p_items) > 200 then raise exception 'Muitos itens de uma vez.'; end if;
  select * into t from public.table_order_for_update(p_target, 'pos_tables');
  if t.status not in ('open', 'bill_requested') then raise exception 'A comanda de destino já foi encerrada.'; end if;
  select label into v_target_label from table_orders where id = p_target;

  select array_agg(distinct it.order_id) into v_sources
    from table_order_items it
   where it.id = any(p_items) and it.organization_id = t.org_id and it.status <> 'cancelled';
  if v_sources is null then raise exception 'Itens não encontrados.'; end if;
  if p_target = any(v_sources) and cardinality(v_sources) = 1 then
    raise exception 'Os itens já estão nesta comanda.';
  end if;

  foreach v_src in array v_sources loop
    if v_src = p_target then continue; end if;
    perform 1 from public.table_order_for_update(v_src, 'pos_tables') s
     where s.branch_id = t.branch_id and s.status in ('open', 'bill_requested');
    if not found then raise exception 'Só dá para mover itens entre comandas abertas da mesma filial.'; end if;
  end loop;

  update table_order_items set order_id = p_target
   where id = any(p_items) and organization_id = t.org_id and status <> 'cancelled' and order_id <> p_target;
  get diagnostics v_moved = row_count;

  foreach v_src in array v_sources loop
    if v_src = p_target then continue; end if;
    insert into audit_logs (organization_id, branch_id, user_id, action, entity_type, entity_id, old_value, new_value)
    values (t.org_id, t.branch_id, t.profile_id, 'table_items_moved', 'table_orders', v_src,
            jsonb_build_object('from', v_src), jsonb_build_object('to', p_target, 'to_label', v_target_label));
    if not exists (select 1 from table_order_items where order_id = v_src and status <> 'cancelled') then
      update table_orders set status = 'cancelled', closed_at = now(),
             cancel_reason = left('Juntada com ' || v_target_label, 200), updated_at = now()
       where id = v_src;
    end if;
  end loop;

  update table_orders set updated_at = now() where id = p_target;
  return v_moved;
end;
$$;

-- ---------------------------------------------------------------- dividir
-- Cria uma comanda avulsa com os itens escolhidos, para pagar à parte. Mantém o tipo
-- (mesa, balcão, retirada) e a situação da original; não ocupa a mesa.
create or replace function public.split_table_order(p_order uuid, p_items uuid[], p_customer_name text default null)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  o record; src record; v_code integer; v_id uuid; v_left integer;
begin
  if p_items is null or cardinality(p_items) = 0 then raise exception 'Escolha os itens que vão para a outra conta.'; end if;
  select * into o from public.table_order_for_update(p_order, 'pos_tables');
  if o.status not in ('open', 'bill_requested') then raise exception 'Esta comanda já foi encerrada.'; end if;
  select * into src from table_orders where id = p_order;

  if exists (select 1 from unnest(p_items) x
              where not exists (select 1 from table_order_items it
                                 where it.id = x and it.order_id = p_order and it.status <> 'cancelled')) then
    raise exception 'Algum item não é desta comanda. Atualize a tela.';
  end if;
  select count(*) into v_left from table_order_items
   where order_id = p_order and status <> 'cancelled' and not (id = any(p_items));
  if v_left = 0 then raise exception 'Deixe pelo menos um item na conta original.'; end if;

  perform pg_advisory_xact_lock(hashtext('table_orders:' || o.branch_id::text));
  select coalesce(max(code), 0) + 1 into v_code from table_orders
   where branch_id = o.branch_id
     and opened_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';

  insert into table_orders (organization_id, branch_id, table_id, code, label, status, guests, customer_name,
                            customer_phone, pickup_at, service_type, opened_by, opened_by_name)
  values (o.org_id, o.branch_id, null, v_code, left(src.label || ' · à parte', 60), src.status, 1,
          coalesce(nullif(btrim(p_customer_name), ''), src.customer_name),
          src.customer_phone, src.pickup_at, src.service_type, o.profile_id, o.profile_name)
  returning id into v_id;

  update table_order_items set order_id = v_id where id = any(p_items) and order_id = p_order;
  update table_orders set guests = greatest(1, guests - 1), updated_at = now() where id = p_order and guests > 1;

  insert into audit_logs (organization_id, branch_id, user_id, action, entity_type, entity_id, old_value, new_value)
  values (o.org_id, o.branch_id, o.profile_id, 'table_order_split', 'table_orders', p_order,
          jsonb_build_object('label', src.label), jsonb_build_object('new_order', v_id, 'items', cardinality(p_items)));
  return v_id;
end;
$$;

revoke all on function public.move_table_order_items(uuid[], uuid) from public, anon;
grant execute on function public.move_table_order_items(uuid[], uuid) to authenticated;
revoke all on function public.split_table_order(uuid, uuid[], text) from public, anon;
grant execute on function public.split_table_order(uuid, uuid[], text) to authenticated;

notify pgrst, 'reload schema';
