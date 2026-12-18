-- Pedido de casa pelo cardápio digital: o cliente pede delivery ou retirada pelo link da casa (sem login).
-- - restaurant_settings ganha a configuração (WhatsApp, horários, taxa por bairro, pedido mínimo, pagamentos, Pix);
-- - restaurant_online_orders passa a guardar também os pedidos de casa (channel = delivery / pickup);
-- - public_menu devolve 'home' (o que o cliente precisa para pedir) quando o link não é de uma mesa;
-- - public_place_home_order: o cliente envia (preço sempre calculado aqui, igual ao pedido da mesa);
-- - public_home_order / public_cancel_home_order: o cliente acompanha (ou desiste enquanto ninguém aceitou);
-- - accept_home_order: a equipe aceita e o pedido vira delivery/retirada (cozinha, impressora, cobrança);
-- - set_home_orders_paused: o caixa pausa os pedidos online (cozinha cheia) sem mexer no resto.
-- Segurança: o cliente só fala com o banco por estas funções públicas; tabelas continuam fechadas (RLS).
-- Rodar DEPOIS de restaurant_pizza_online.sql. Idempotente.

-- ---------------------------------------------------------------- configuração por filial
alter table public.restaurant_settings add column if not exists home_orders boolean not null default false;
alter table public.restaurant_settings add column if not exists home_paused boolean not null default false;
alter table public.restaurant_settings add column if not exists home_delivery boolean not null default true;
alter table public.restaurant_settings add column if not exists home_pickup boolean not null default true;
alter table public.restaurant_settings add column if not exists whatsapp text;
alter table public.restaurant_settings add column if not exists delivery_fee numeric(12,2) not null default 0;
alter table public.restaurant_settings add column if not exists free_delivery_over numeric(12,2);
alter table public.restaurant_settings add column if not exists delivery_zones jsonb not null default '[]'::jsonb;
alter table public.restaurant_settings add column if not exists min_order numeric(12,2) not null default 0;
alter table public.restaurant_settings add column if not exists delivery_eta_min integer not null default 45;
alter table public.restaurant_settings add column if not exists pickup_eta_min integer not null default 20;
alter table public.restaurant_settings add column if not exists pay_card boolean not null default true;
alter table public.restaurant_settings add column if not exists pay_cash boolean not null default true;
alter table public.restaurant_settings add column if not exists pay_pix boolean not null default false;
alter table public.restaurant_settings add column if not exists pix_key text;
alter table public.restaurant_settings add column if not exists pix_key_type text;
alter table public.restaurant_settings add column if not exists pix_name text;
alter table public.restaurant_settings add column if not exists pix_city text;
-- [{d: 0..6 (domingo = 0), open: "HH:MM", close: "HH:MM"}]; fechar antes de abrir = passa da meia-noite. Vazio = sempre aberto.
alter table public.restaurant_settings add column if not exists hours jsonb not null default '[]'::jsonb;
alter table public.restaurant_settings add column if not exists home_notice text;

-- ---------------------------------------------------------------- pedidos de casa na mesma fila dos pedidos pelo celular
alter table public.restaurant_online_orders add column if not exists channel text not null default 'table';
alter table public.restaurant_online_orders add column if not exists customer_phone text;
alter table public.restaurant_online_orders add column if not exists delivery_address text;
alter table public.restaurant_online_orders add column if not exists delivery_details jsonb;
alter table public.restaurant_online_orders add column if not exists delivery_fee numeric(12,2) not null default 0;
alter table public.restaurant_online_orders add column if not exists payment text;
alter table public.restaurant_online_orders add column if not exists change_for numeric(12,2);
alter table public.restaurant_online_orders add column if not exists notes text;
alter table public.restaurant_online_orders add column if not exists home_code integer;
alter table public.restaurant_online_orders add column if not exists eta_at timestamptz;

-- Número do pedido online na comanda (o cliente fala "pedido 12" e a equipe acha).
alter table public.table_orders add column if not exists online_code integer;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'restaurant_online_orders_channel_check') then
    alter table public.restaurant_online_orders add constraint restaurant_online_orders_channel_check
      check (channel in ('table', 'delivery', 'pickup'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'restaurant_online_orders_payment_check') then
    alter table public.restaurant_online_orders add constraint restaurant_online_orders_payment_check
      check (payment is null or payment in ('cash', 'pix', 'credit', 'debit'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'restaurant_online_orders_home_text_check') then
    alter table public.restaurant_online_orders add constraint restaurant_online_orders_home_text_check
      check ((customer_phone is null or length(customer_phone) <= 20)
             and (delivery_address is null or length(delivery_address) <= 300)
             and (notes is null or length(notes) <= 300)
             and (delivery_details is null or (jsonb_typeof(delivery_details) = 'object' and length(delivery_details::text) <= 2000)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'restaurant_settings_home_check') then
    alter table public.restaurant_settings add constraint restaurant_settings_home_check
      check ((whatsapp is null or whatsapp ~ '^[0-9]{10,13}$')
             and delivery_fee between 0 and 500 and min_order between 0 and 10000
             and (free_delivery_over is null or free_delivery_over between 0 and 10000)
             and delivery_eta_min between 5 and 300 and pickup_eta_min between 5 and 300
             and jsonb_typeof(delivery_zones) = 'array' and length(delivery_zones::text) <= 8000
             and jsonb_typeof(hours) = 'array' and length(hours::text) <= 4000
             and (pix_key is null or length(pix_key) <= 77)
             and (pix_key_type is null or pix_key_type in ('cpf', 'cnpj', 'phone', 'email', 'random'))
             and (pix_name is null or length(pix_name) <= 25)
             and (pix_city is null or length(pix_city) <= 15)
             and (home_notice is null or length(home_notice) <= 200));
  end if;
end;
$$;

create index if not exists restaurant_online_orders_home_phone_idx
  on public.restaurant_online_orders(branch_id, customer_phone, created_at desc) where channel <> 'table';

-- ---------------------------------------------------------------- horário de funcionamento
-- Aberto agora (horário de Brasília)? Lista vazia = sem horário definido = aberto.
create or replace function public.restaurant_open_now(p_hours jsonb)
returns boolean
language plpgsql stable
as $$
declare v_now timestamp := now() at time zone 'America/Sao_Paulo';
        v_dow int := extract(dow from v_now)::int; v_time time := v_now::time;
        v_prev int := (extract(dow from v_now)::int + 6) % 7; h jsonb; v_open time; v_close time;
begin
  if p_hours is null or jsonb_typeof(p_hours) <> 'array' or jsonb_array_length(p_hours) = 0 then return true; end if;
  for h in select * from jsonb_array_elements(p_hours) loop
    begin
      v_open := (h->>'open')::time; v_close := (h->>'close')::time;
    exception when others then
      continue;
    end;
    if v_close > v_open then
      if (h->>'d')::int = v_dow and v_time >= v_open and v_time < v_close then return true; end if;
    else
      -- Passa da meia-noite: 18:00 às 02:00.
      if (h->>'d')::int = v_dow and v_time >= v_open then return true; end if;
      if (h->>'d')::int = v_prev and v_time < v_close then return true; end if;
    end if;
  end loop;
  return false;
end;
$$;

-- ---------------------------------------------------------------- configuração (dono / gerente)
create or replace function public.save_home_order_settings(p_branch uuid, p_settings jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
declare a record; s jsonb := coalesce(p_settings, '{}'::jsonb); v_zones jsonb := '[]'::jsonb; z jsonb; v_hours jsonb := '[]'::jsonb; h jsonb;
        v_whats text := nullif(regexp_replace(coalesce(s->>'whatsapp', ''), '\D', '', 'g'), '');
        v_home boolean := coalesce((s->>'home_orders')::boolean, false);
        v_delivery boolean := coalesce((s->>'home_delivery')::boolean, true);
        v_pickup boolean := coalesce((s->>'home_pickup')::boolean, true);
        v_card boolean := coalesce((s->>'pay_card')::boolean, true);
        v_cash boolean := coalesce((s->>'pay_cash')::boolean, true);
        v_pix boolean := coalesce((s->>'pay_pix')::boolean, false);
        v_pix_key text := nullif(btrim(coalesce(s->>'pix_key', '')), '');
        v_pix_type text := nullif(s->>'pix_key_type', '');
        v_pix_name text := nullif(btrim(coalesce(s->>'pix_name', '')), '');
        v_pix_city text := nullif(btrim(coalesce(s->>'pix_city', '')), '');
begin
  select * into a from public.restaurant_actor(p_branch, 'pos_products');
  if jsonb_typeof(s) <> 'object' then raise exception 'Configuração inválida.'; end if;
  if v_whats is not null and length(v_whats) in (10, 11) then v_whats := '55' || v_whats; end if;
  if v_whats is not null and v_whats !~ '^55[0-9]{10,11}$' then raise exception 'WhatsApp inválido. Use DDD + número.'; end if;
  if v_home and v_whats is null then raise exception 'Informe o WhatsApp da loja para receber os pedidos.'; end if;
  if v_home and not (v_delivery or v_pickup) then raise exception 'Ligue a entrega, a retirada ou as duas.'; end if;
  if v_home and not (v_card or v_cash or v_pix) then raise exception 'Escolha pelo menos uma forma de pagamento.'; end if;
  if v_pix and (v_pix_key is null or v_pix_type is null or v_pix_name is null or v_pix_city is null) then
    raise exception 'Para receber por Pix, preencha a chave, o tipo da chave, o nome e a cidade do recebedor.';
  end if;

  if jsonb_typeof(s->'delivery_zones') = 'array' then
    if jsonb_array_length(s->'delivery_zones') > 80 then raise exception 'No máximo 80 bairros.'; end if;
    for z in select * from jsonb_array_elements(s->'delivery_zones') loop
      if nullif(btrim(coalesce(z->>'name', '')), '') is null then continue; end if;
      if coalesce((z->>'fee')::numeric, -1) < 0 or (z->>'fee')::numeric > 500 then
        raise exception 'Taxa inválida no bairro %.', z->>'name';
      end if;
      v_zones := v_zones || jsonb_build_array(jsonb_build_object('name', left(btrim(z->>'name'), 60), 'fee', round((z->>'fee')::numeric, 2)));
    end loop;
  end if;

  if jsonb_typeof(s->'hours') = 'array' then
    if jsonb_array_length(s->'hours') > 21 then raise exception 'Horários demais.'; end if;
    for h in select * from jsonb_array_elements(s->'hours') loop
      begin
        perform (h->>'open')::time, (h->>'close')::time;
      exception when others then
        raise exception 'Horário inválido.';
      end;
      if (h->>'d')::int not between 0 and 6 then raise exception 'Dia da semana inválido.'; end if;
      if (h->>'open')::time = (h->>'close')::time then raise exception 'O horário de abrir e fechar não pode ser igual.'; end if;
      v_hours := v_hours || jsonb_build_array(jsonb_build_object('d', (h->>'d')::int,
                   'open', to_char((h->>'open')::time, 'HH24:MI'), 'close', to_char((h->>'close')::time, 'HH24:MI')));
    end loop;
  end if;

  insert into restaurant_settings (branch_id, organization_id) values (p_branch, a.org_id) on conflict (branch_id) do nothing;
  update restaurant_settings set
    home_orders = v_home,
    home_delivery = v_delivery,
    home_pickup = v_pickup,
    whatsapp = v_whats,
    delivery_fee = round(greatest(coalesce((s->>'delivery_fee')::numeric, 0), 0), 2),
    free_delivery_over = case when coalesce((s->>'free_delivery_over')::numeric, 0) > 0 then round((s->>'free_delivery_over')::numeric, 2) end,
    delivery_zones = v_zones,
    min_order = round(greatest(coalesce((s->>'min_order')::numeric, 0), 0), 2),
    delivery_eta_min = coalesce((s->>'delivery_eta_min')::int, 45),
    pickup_eta_min = coalesce((s->>'pickup_eta_min')::int, 20),
    pay_card = v_card, pay_cash = v_cash, pay_pix = v_pix,
    pix_key = v_pix_key, pix_key_type = v_pix_type, pix_name = v_pix_name, pix_city = v_pix_city,
    hours = v_hours,
    home_notice = left(nullif(btrim(coalesce(s->>'home_notice', '')), ''), 200),
    updated_at = now()
  where branch_id = p_branch;
end;
$$;

-- Pausar / voltar a receber (o caixa decide na hora; não precisa de acesso ao cardápio).
create or replace function public.set_home_orders_paused(p_branch uuid, p_paused boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare a record;
begin
  select * into a from public.restaurant_actor(p_branch, 'pos_tables');
  update restaurant_settings set home_paused = coalesce(p_paused, false), updated_at = now() where branch_id = p_branch;
  if not found then raise exception 'Os pedidos de casa ainda não foram configurados nesta filial.'; end if;
end;
$$;

-- ---------------------------------------------------------------- preço dos itens (mesmas regras do pedido da mesa)
-- p_items: [{product_id, quantity, notes?, options?: [ids]}] ou {pizza: {size_id, flavors, crust_id}, quantity, notes}.
-- Devolve {lines, total}. O preço vem sempre do cadastro, nunca do celular.
create or replace function public.restaurant_price_online_items(p_org uuid, p_branch uuid, p_items jsonb)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_item jsonb; p record; v_qty int; v_total_qty int := 0; v_lines jsonb := '[]'::jsonb;
        v_total numeric := 0; v_chosen text[]; v_known text[]; v_group jsonb; v_opt jsonb; v_in_group int;
        v_extra numeric; v_names text[]; v_today date := (now() at time zone 'America/Sao_Paulo')::date;
        v_pz jsonb; s record; v_flavor_ids uuid[]; v_n int; v_sum numeric; v_fnames text[]; f record;
        v_crust_id uuid; v_crust_name text; v_crust_price numeric; v_price numeric;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'O pedido está vazio.'; end if;
  if jsonb_array_length(p_items) > 30 then raise exception 'Pedido grande demais. Divida em dois pedidos.'; end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    begin
      v_qty := (v_item->>'quantity')::int;
    exception when others then
      raise exception 'Quantidade inválida.';
    end;
    if v_qty is null or v_qty < 1 or v_qty > 20 then raise exception 'Quantidade inválida (de 1 a 20 por item).'; end if;
    v_total_qty := v_total_qty + v_qty;
    if v_total_qty > 60 then raise exception 'Pedido grande demais. Divida em dois pedidos.'; end if;

    if jsonb_typeof(v_item->'pizza') = 'object' then
      v_pz := v_item->'pizza';
      select * into s from pizza_sizes
       where id = nullif(v_pz->>'size_id', '')::uuid and organization_id = p_org and active;
      if s.id is null then raise exception 'O tamanho da pizza mudou. Atualize a página.'; end if;
      if jsonb_typeof(v_pz->'flavors') <> 'array' then raise exception 'Escolha os sabores da pizza.'; end if;
      select coalesce(array_agg(x::uuid), '{}') into v_flavor_ids from jsonb_array_elements_text(v_pz->'flavors') x;
      v_n := cardinality(v_flavor_ids);
      if v_n = 0 then raise exception 'Escolha pelo menos um sabor.'; end if;
      if v_n > s.max_flavors then raise exception 'A pizza % aceita até % sabor(es).', s.name, s.max_flavors; end if;
      v_sum := 0; v_fnames := '{}';
      for i in 1..v_n loop
        select pr.id, pr.name, (pr.pizza_prices->>s.id::text)::numeric as price, pr.sold_out_on into f
          from products pr left join product_categories c on c.id = pr.category_id
         where pr.id = v_flavor_ids[i] and pr.organization_id = p_org and pr.active and pr.menu_item is not false
           and pr.show_online and coalesce(c.show_online, true)
           and (pr.branch_id is null or pr.branch_id = p_branch);
        if f.id is null then raise exception 'Um sabor saiu do cardápio. Atualize a página.'; end if;
        if f.price is null then raise exception '% não é feita no tamanho %.', f.name, s.name; end if;
        if f.sold_out_on is not distinct from v_today then raise exception '% está esgotada hoje.', f.name; end if;
        v_sum := v_sum + f.price;
        v_fnames := v_fnames || f.name;
      end loop;
      v_price := round(v_sum / v_n, 2);
      v_crust_id := null; v_crust_name := null; v_crust_price := null;
      if nullif(v_pz->>'crust_id', '') is not null then
        select id, name, (prices->>s.id::text)::numeric into v_crust_id, v_crust_name, v_crust_price from pizza_crusts
         where id = (v_pz->>'crust_id')::uuid and organization_id = p_org and active;
        if v_crust_id is null or v_crust_price is null then raise exception 'A borda escolhida mudou. Atualize a página.'; end if;
        v_price := v_price + v_crust_price;
      end if;
      v_lines := v_lines || jsonb_build_array(jsonb_build_object(
        'pizza', jsonb_build_object('size_id', s.id, 'flavors', to_jsonb(v_flavor_ids), 'crust_id', v_crust_id),
        'product_id', null, 'quantity', v_qty, 'options', '[]'::jsonb,
        'notes', nullif(left(btrim(coalesce(v_item->>'notes', '')), 140), ''),
        'name', public.pizza_display_name(s.name, v_fnames) || coalesce(' · Borda ' || v_crust_name, ''),
        'option_names', '[]'::jsonb, 'unit_price', v_price));
      v_total := v_total + v_price * v_qty;
      continue;
    end if;

    select pr.id, pr.name, pr.price, pr.option_groups, pr.sold_out_on into p
      from products pr left join product_categories c on c.id = pr.category_id
     where pr.id = nullif(v_item->>'product_id', '')::uuid and pr.organization_id = p_org
       and pr.active and pr.menu_item is not false and pr.price > 0
       and pr.show_online and coalesce(c.show_online, true)
       and (pr.branch_id is null or pr.branch_id = p_branch);
    if p.id is null then raise exception 'Um item saiu do cardápio. Atualize a página.'; end if;
    if p.sold_out_on is not distinct from v_today then raise exception '% está esgotado hoje.', p.name; end if;

    select coalesce(array_agg(distinct x), '{}') into v_chosen
      from jsonb_array_elements_text(case when jsonb_typeof(v_item->'options') = 'array' then v_item->'options' else '[]'::jsonb end) x;
    select coalesce(array_agg(op->>'id'), '{}') into v_known
      from jsonb_array_elements(coalesce(p.option_groups, '[]'::jsonb)) g, jsonb_array_elements(g->'options') op;
    if exists (select 1 from unnest(v_chosen) c where c <> all(v_known)) then
      raise exception 'As opções de % mudaram. Atualize a página.', p.name;
    end if;
    v_extra := 0; v_names := '{}';
    for v_group in select * from jsonb_array_elements(coalesce(p.option_groups, '[]'::jsonb)) loop
      v_in_group := 0;
      for v_opt in select * from jsonb_array_elements(v_group->'options') loop
        if (v_opt->>'id') = any(v_chosen) then
          v_in_group := v_in_group + 1;
          v_extra := v_extra + (v_opt->>'price')::numeric;
          v_names := v_names || (v_opt->>'name');
        end if;
      end loop;
      if v_in_group < (v_group->>'min')::int then
        raise exception '%: escolha % em "%".', p.name,
          case when (v_group->>'min')::int = 1 then 'uma opção' else (v_group->>'min') || ' opções' end, v_group->>'name';
      end if;
      if v_in_group > (v_group->>'max')::int then
        raise exception '%: no máximo % em "%".', p.name, v_group->>'max', v_group->>'name';
      end if;
    end loop;

    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'product_id', p.id, 'quantity', v_qty, 'options', to_jsonb(v_chosen),
      'notes', nullif(left(btrim(coalesce(v_item->>'notes', '')), 140), ''),
      'name', p.name, 'option_names', to_jsonb(v_names), 'unit_price', p.price + v_extra));
    v_total := v_total + (p.price + v_extra) * v_qty;
  end loop;

  return jsonb_build_object('lines', v_lines, 'total', round(v_total, 2));
end;
$$;
revoke all on function public.restaurant_price_online_items(uuid, uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- filial que recebe pedidos de casa
-- A do link (?filial=) ou, sem filial no link, a única da empresa com pedidos de casa ligados.
create or replace function public.restaurant_home_branch(p_org uuid, p_branch uuid)
returns uuid
language sql stable security definer set search_path = public
as $$
  select case
    when p_branch is not null then
      (select b.id from branches b join restaurant_settings s on s.branch_id = b.id
        where b.id = p_branch and b.organization_id = p_org and b.active and s.home_orders)
    else
      (select min(b.id::text)::uuid from branches b join restaurant_settings s on s.branch_id = b.id
        where b.organization_id = p_org and b.active and s.home_orders
       having count(*) = 1)
  end;
$$;
revoke all on function public.restaurant_home_branch(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- cardápio público (agora com o pedido de casa)
create or replace function public.public_menu(p_org uuid, p_branch uuid default null, p_table uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_org record; v_branch_id uuid := p_branch; v_branch text; v_table text; v_mode text := 'off';
        q_org uuid; q_table uuid; q_branch uuid; v_reserved boolean := false; v_pizza jsonb;
        v_today date := (now() at time zone 'America/Sao_Paulo')::date;
        v_home_branch uuid; st record; v_home jsonb; v_home_branches jsonb;
begin
  select id, coalesce(nullif(btrim(trade_name), ''), name) as name, segment,
         menu_logo_url, menu_cover_url, menu_tagline, menu_theme into v_org
    from organizations where id = p_org;
  if v_org.id is null or v_org.segment <> 'restaurant' then return null; end if;
  if p_table is not null then
    select t.table_id, t.label, t.branch_id, t.org_id, t.mode into q_table, v_table, q_branch, q_org, v_mode
      from public.restaurant_qr_table(p_table) t;
    if v_table is not null and q_org = p_org then
      v_branch_id := q_branch;
      v_reserved := exists (select 1 from public.restaurant_table_hold(q_table))
                    and not exists (select 1 from table_orders where table_id = q_table and status in ('open', 'bill_requested'));
    else
      v_table := null; v_mode := 'off';
    end if;
  end if;

  -- Sem mesa: pedido de casa (delivery / retirada), se a filial tiver ligado.
  if v_table is null and public.has_module(p_org, 'unyx_pos') then
    v_home_branch := public.restaurant_home_branch(p_org, p_branch);
    if v_home_branch is not null then
      v_branch_id := v_home_branch;
      select * into st from restaurant_settings where branch_id = v_home_branch;
      v_home := jsonb_build_object(
        'branch_id', v_home_branch,
        'open', not st.home_paused and public.restaurant_open_now(st.hours),
        'paused', st.home_paused,
        'delivery', st.home_delivery,
        'pickup', st.home_pickup,
        'delivery_fee', st.delivery_fee,
        'free_delivery_over', st.free_delivery_over,
        'zones', st.delivery_zones,
        'min_order', st.min_order,
        'delivery_eta', st.delivery_eta_min,
        'pickup_eta', st.pickup_eta_min,
        'payments', jsonb_build_object('card', st.pay_card, 'cash', st.pay_cash, 'pix', st.pay_pix),
        'pix', case when st.pay_pix then jsonb_build_object('key', st.pix_key, 'type', st.pix_key_type, 'name', st.pix_name, 'city', st.pix_city) end,
        'whatsapp', st.whatsapp,
        'hours', st.hours,
        'notice', st.home_notice);
    elsif p_branch is null then
      -- Várias filiais recebendo: o cliente escolhe de qual quer pedir.
      select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name) into v_home_branches
        from branches b join restaurant_settings s on s.branch_id = b.id
       where b.organization_id = p_org and b.active and s.home_orders;
    end if;
  end if;

  if v_branch_id is not null then
    select name into v_branch from branches where id = v_branch_id and organization_id = p_org and active;
  end if;
  if exists (select 1 from pizza_sizes where organization_id = p_org and active) then
    v_pizza := jsonb_build_object(
      'sizes', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'slices', slices, 'max_flavors', max_flavors) order by sort)
                  from pizza_sizes where organization_id = p_org and active),
      'crusts', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'prices', prices) order by sort)
                  from pizza_crusts where organization_id = p_org and active), '[]'::jsonb));
  end if;
  return jsonb_build_object(
    'store', v_org.name,
    'branch', v_branch,
    'logo', v_org.menu_logo_url,
    'cover', v_org.menu_cover_url,
    'tagline', v_org.menu_tagline,
    'theme', v_org.menu_theme,
    'table', v_table,
    'reserved', v_reserved,
    'ordering', v_table is not null and coalesce(v_mode, 'off') <> 'off' and not v_reserved,
    'pizza', v_pizza,
    'home', v_home,
    'home_branches', v_home_branches,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'description', p.description, 'price', p.price,
               'section', coalesce(c.name, nullif(btrim(p.category), ''), 'Outros'),
               'section_sort', coalesce(c.sort_order, 0), 'sort', p.menu_sort,
               'image_url', p.image_url, 'sold_out', p.sold_out_on is not distinct from v_today,
               'options', coalesce(p.option_groups, '[]'::jsonb),
               'pizza_prices', case when v_pizza is not null then p.pizza_prices end)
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

-- Comparar bairro sem acento ("São João" = "sao joao") sem depender da extensão unaccent.
create or replace function public.unaccent_safe(p text)
returns text
language sql immutable
as $$
  select translate(btrim(coalesce(p, '')),
    'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
    'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC');
$$;

-- ---------------------------------------------------------------- cliente envia o pedido de casa
-- p_order: {type: delivery|pickup, name, phone, address: {cep, street, number, complement, district, city, reference},
--           payment: credit|debit|cash|pix, change_for?, notes?, items: [...]}. Devolve {id, code, total}.
create or replace function public.public_place_home_order(p_org uuid, p_branch uuid, p_order jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_branch uuid; st record; o jsonb := coalesce(p_order, '{}'::jsonb); v_type text := o->>'type';
        v_name text := left(btrim(coalesce(o->>'name', '')), 60);
        v_phone text := regexp_replace(coalesce(o->>'phone', ''), '\D', '', 'g');
        v_addr jsonb := case when jsonb_typeof(o->'address') = 'object' then o->'address' else '{}'::jsonb end;
        v_details jsonb; v_address text; v_district text; v_fee numeric := 0; v_zone jsonb;
        v_payment text := nullif(o->>'payment', ''); v_change numeric; v_priced jsonb; v_subtotal numeric;
        v_code int; v_id uuid; v_notes text := left(nullif(btrim(coalesce(o->>'notes', '')), ''), 300);
begin
  if jsonb_typeof(o) <> 'object' then raise exception 'Pedido inválido.'; end if;
  if not exists (select 1 from organizations where id = p_org and segment = 'restaurant') or not public.has_module(p_org, 'unyx_pos') then
    raise exception 'Este cardápio não recebe pedidos.';
  end if;
  v_branch := public.restaurant_home_branch(p_org, p_branch);
  if v_branch is null then raise exception 'Esta loja não está recebendo pedidos pelo cardápio.'; end if;
  select * into st from restaurant_settings where branch_id = v_branch;
  if st.home_paused then raise exception 'A loja pausou os pedidos por alguns minutos. Tente de novo daqui a pouco.'; end if;
  if not public.restaurant_open_now(st.hours) then raise exception 'A loja está fechada agora. Veja o horário de funcionamento.'; end if;

  if v_type = 'delivery' and not st.home_delivery then raise exception 'A loja não está fazendo entregas agora.'; end if;
  if v_type = 'pickup' and not st.home_pickup then raise exception 'A loja não está fazendo retirada agora.'; end if;
  if v_type is null or v_type not in ('delivery', 'pickup') then raise exception 'Escolha entrega ou retirada.'; end if;

  if length(v_name) < 2 then raise exception 'Informe o seu nome.'; end if;
  if length(v_phone) in (12, 13) and left(v_phone, 2) = '55' then v_phone := substr(v_phone, 3); end if;
  if length(v_phone) not in (10, 11) then raise exception 'Informe o seu WhatsApp com DDD.'; end if;

  if v_type = 'delivery' then
    v_details := jsonb_build_object(
      'cep', left(btrim(coalesce(v_addr->>'cep', '')), 9),
      'street', left(btrim(coalesce(v_addr->>'street', '')), 120),
      'number', left(btrim(coalesce(v_addr->>'number', '')), 12),
      'complement', left(btrim(coalesce(v_addr->>'complement', '')), 60),
      'district', left(btrim(coalesce(v_addr->>'district', '')), 60),
      'city', left(btrim(coalesce(v_addr->>'city', '')), 60),
      'reference', left(btrim(coalesce(v_addr->>'reference', '')), 120));
    if v_details->>'street' = '' then raise exception 'Informe a rua.'; end if;
    if v_details->>'number' = '' then raise exception 'Informe o número (ou S/N).'; end if;
    v_district := v_details->>'district';
    if v_district = '' then raise exception 'Informe o bairro.'; end if;
    v_address := left(concat_ws(' - ', nullif(concat_ws(', ', nullif(v_details->>'street', ''), nullif(v_details->>'number', '')), ''),
                                nullif(v_details->>'complement', ''), v_district, nullif(v_details->>'city', '')), 300);
    if jsonb_array_length(st.delivery_zones) > 0 then
      select z.value into v_zone from jsonb_array_elements(st.delivery_zones) z
       where lower(public.unaccent_safe(z.value->>'name')) = lower(public.unaccent_safe(v_district)) limit 1;
      if v_zone is null then raise exception 'A loja não entrega no bairro %.', v_district; end if;
      v_fee := (v_zone->>'fee')::numeric;
    else
      v_fee := st.delivery_fee;
    end if;
  end if;

  v_priced := public.restaurant_price_online_items(p_org, v_branch, o->'items');
  v_subtotal := (v_priced->>'total')::numeric;
  if v_subtotal < st.min_order then
    raise exception 'O pedido mínimo é de R$ %.', to_char(st.min_order, 'FM999G990D00');
  end if;
  if v_type = 'delivery' and st.free_delivery_over is not null and v_subtotal >= st.free_delivery_over then v_fee := 0; end if;

  if v_payment is null or v_payment not in ('credit', 'debit', 'cash', 'pix') then raise exception 'Escolha a forma de pagamento.'; end if;
  if (v_payment in ('credit', 'debit') and not st.pay_card) or (v_payment = 'cash' and not st.pay_cash) or (v_payment = 'pix' and not st.pay_pix) then
    raise exception 'A loja não aceita essa forma de pagamento.';
  end if;
  if v_payment = 'cash' and nullif(o->>'change_for', '') is not null then
    begin
      v_change := round((o->>'change_for')::numeric, 2);
    exception when others then
      raise exception 'Valor do troco inválido.';
    end;
    if v_change < v_subtotal + v_fee then raise exception 'O troco precisa ser para um valor maior que o total do pedido.'; end if;
    if v_change > 10000 then raise exception 'Valor do troco inválido.'; end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('home_orders:' || v_branch::text));
  if (select count(*) from restaurant_online_orders
       where branch_id = v_branch and channel <> 'table' and customer_phone = v_phone and status = 'pending') >= 3 then
    raise exception 'Você já tem pedidos aguardando a loja. Espere a confirmação ou fale com a loja pelo WhatsApp.';
  end if;
  if (select count(*) from restaurant_online_orders
       where branch_id = v_branch and channel <> 'table' and customer_phone = v_phone and created_at > now() - interval '1 hour') >= 8 then
    raise exception 'Muitos pedidos seguidos deste telefone. Fale com a loja pelo WhatsApp.';
  end if;
  if (select count(*) from restaurant_online_orders where branch_id = v_branch and status = 'pending') >= 50 then
    raise exception 'A loja está com muitos pedidos aguardando. Tente de novo em alguns minutos.';
  end if;

  select coalesce(max(home_code), 0) + 1 into v_code from restaurant_online_orders
   where branch_id = v_branch and channel <> 'table'
     and created_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';

  insert into restaurant_online_orders (organization_id, branch_id, table_id, table_label, customer_name, items, total,
                                        channel, customer_phone, delivery_address, delivery_details, delivery_fee,
                                        payment, change_for, notes, home_code)
  values (p_org, v_branch, null, case when v_type = 'delivery' then 'Delivery' else 'Retirada' end, v_name,
          v_priced->'lines', v_subtotal + v_fee, v_type, v_phone, v_address, v_details, v_fee,
          v_payment, v_change, v_notes, v_code)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'code', v_code, 'total', v_subtotal + v_fee, 'fee', v_fee);
end;
$$;

-- ---------------------------------------------------------------- cliente acompanha o pedido
-- O id é o comprovante: só quem fez o pedido (e guardou o id) consegue consultar. Vale por 2 dias.
create or replace function public.public_home_order(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare r record; o record; v_step text; v_kitchen int; v_ready int;
        v_eta timestamptz; v_dispatched timestamptz; v_paid boolean := false;
begin
  select * into r from restaurant_online_orders
   where id = p_id and channel <> 'table' and created_at > now() - interval '2 days';
  if r.id is null then return null; end if;
  if r.status = 'pending' then
    v_step := 'received';
  elsif r.status = 'rejected' then
    v_step := 'rejected';
  else
    select * into o from table_orders where id = r.order_id;
    if o.id is not null then
      v_eta := o.pickup_at; v_dispatched := o.dispatched_at; v_paid := o.delivery_payment = 'paid';
    end if;
    if o.id is null or o.status = 'cancelled' then
      v_step := 'cancelled';
    elsif o.status = 'closed' then
      v_step := 'done';
    elsif o.dispatched_at is not null then
      v_step := 'dispatched';
    else
      select count(*) filter (where station <> 'none' and status <> 'cancelled'),
             count(*) filter (where station <> 'none' and status in ('ready', 'delivered'))
        into v_kitchen, v_ready
        from table_order_items where order_id = o.id;
      v_step := case when v_kitchen > 0 and v_ready = v_kitchen then 'ready' else 'preparing' end;
    end if;
  end if;
  return jsonb_build_object(
    'id', r.id, 'code', r.home_code, 'type', r.channel, 'status', r.status, 'step', v_step,
    'reject_reason', r.reject_reason, 'created_at', r.created_at, 'decided_at', r.decided_at,
    'eta_at', coalesce(v_eta, r.eta_at), 'dispatched_at', v_dispatched,
    'customer_name', r.customer_name, 'total', r.total, 'fee', r.delivery_fee, 'payment', r.payment,
    'paid', coalesce(v_paid, false),
    'items', (select jsonb_agg(jsonb_build_object(
                'name', (x->>'name') || coalesce(' (' || (select string_agg(n, ', ') from jsonb_array_elements_text(x->'option_names') n) || ')', ''),
                'quantity', (x->>'quantity')::numeric, 'unit_price', (x->>'unit_price')::numeric, 'notes', x->>'notes'))
                from jsonb_array_elements(r.items) x),
    'whatsapp', (select whatsapp from restaurant_settings where branch_id = r.branch_id));
end;
$$;

-- O cliente desiste enquanto ninguém aceitou.
create or replace function public.public_cancel_home_order(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare r record;
begin
  select * into r from restaurant_online_orders
   where id = p_id and channel <> 'table' and created_at > now() - interval '2 days' for update;
  if r.id is null then raise exception 'Pedido não encontrado.'; end if;
  if r.status = 'accepted' then raise exception 'A loja já aceitou o pedido. Para cancelar, fale com a loja pelo WhatsApp.'; end if;
  if r.status = 'rejected' then return; end if;
  update restaurant_online_orders set status = 'rejected', reject_reason = 'Cancelado pelo cliente',
         decided_at = now(), decided_by_name = 'Cliente'
   where id = p_id;
end;
$$;

-- ---------------------------------------------------------------- equipe aceita o pedido de casa
-- Vira um pedido de delivery/retirada igual ao lançado no caixa: cozinha, impressora, "Saiu" e cobrança.
create or replace function public.accept_home_order(p_id uuid, p_eta_minutes integer default null, p_paid boolean default false)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare r record; a record; st record; v_order uuid; v_items jsonb; v_pizzas jsonb; v_ids uuid[]; v_eta int; v_payment text;
        v_customer uuid;
begin
  select * into r from restaurant_online_orders
   where id = p_id and organization_id = public.current_organization_id() and channel <> 'table' for update;
  if r.id is null then raise exception 'Pedido não encontrado.'; end if;
  select * into a from public.restaurant_actor(r.branch_id, 'pos_tables');
  if r.status <> 'pending' then
    raise exception 'Este pedido já foi %.', case when r.status = 'accepted' then 'aceito' else 'recusado ou cancelado' end;
  end if;
  select * into st from restaurant_settings where branch_id = r.branch_id;
  v_eta := greatest(5, least(coalesce(p_eta_minutes,
             case when r.channel = 'delivery' then st.delivery_eta_min else st.pickup_eta_min end, 30), 300));
  v_payment := case when r.payment = 'pix' and coalesce(p_paid, false) then 'paid' else r.payment end;

  if r.channel = 'delivery' then
    v_order := public.open_delivery_order(r.branch_id, r.customer_name, r.customer_phone, r.delivery_address,
                                          r.delivery_fee, now() + make_interval(mins => v_eta), r.delivery_details,
                                          v_payment, r.change_for, r.notes);
  else
    v_order := public.open_table_order(r.branch_id, null, null, 1, r.customer_name, 'pickup', r.customer_phone,
                                       now() + make_interval(mins => v_eta));
    update table_orders set notes = r.notes, delivery_payment = v_payment, delivery_change_for = r.change_for
     where id = v_order;
  end if;
  update table_orders set online_code = r.home_code where id = v_order;

  select jsonb_agg(jsonb_build_object('product_id', x->>'product_id', 'quantity', x->'quantity',
                                      'notes', x->>'notes', 'options', coalesce(x->'options', '[]'::jsonb)))
           filter (where jsonb_typeof(x->'pizza') is distinct from 'object'),
         jsonb_agg(jsonb_build_object('size_id', x->'pizza'->>'size_id', 'flavors', x->'pizza'->'flavors',
                                      'crust_id', x->'pizza'->>'crust_id', 'quantity', x->'quantity', 'notes', x->>'notes'))
           filter (where jsonb_typeof(x->'pizza') = 'object')
    into v_items, v_pizzas
    from jsonb_array_elements(r.items) x;
  if v_items is not null then perform public.add_table_order_items(v_order, v_items); end if;
  if v_pizzas is not null then perform public.add_table_order_pizzas(v_order, v_pizzas); end if;

  select coalesce(array_agg(id), '{}') into v_ids from table_order_items
   where order_id = v_order and created_at = now() and product_name <> 'Taxa de entrega';
  update table_order_items set added_by_name = left('Online · ' || r.customer_name, 80) where id = any(v_ids);
  update restaurant_online_orders set status = 'accepted', order_id = v_order, item_ids = v_ids,
         decided_at = now(), decided_by_name = a.profile_name, eta_at = now() + make_interval(mins => v_eta)
   where id = p_id;

  -- O cliente entra no cadastro de Clientes da loja (achado pelo telefone); o endereço fica sempre o último.
  -- Nunca impede o aceite: se algo der errado aqui, o pedido segue.
  begin
    select id into v_customer from customers
     where organization_id = r.organization_id and regexp_replace(coalesce(phone, ''), '\D', '', 'g') in (r.customer_phone, '55' || r.customer_phone)
     order by updated_at desc limit 1;
    if v_customer is null then
      insert into customers (organization_id, branch_id, customer_code, name, phone, status, postal_code, address_line,
                             address_number, complement, neighborhood, city, reference, notes, created_by)
      values (r.organization_id, r.branch_id, '', r.customer_name, r.customer_phone, 'active',
              nullif(r.delivery_details->>'cep', ''), nullif(r.delivery_details->>'street', ''),
              nullif(r.delivery_details->>'number', ''), nullif(r.delivery_details->>'complement', ''),
              nullif(r.delivery_details->>'district', ''), nullif(r.delivery_details->>'city', ''),
              nullif(r.delivery_details->>'reference', ''), 'Cadastrado pelo pedido online do cardápio.', a.profile_id);
    elsif r.channel = 'delivery' then
      update customers set
        postal_code = coalesce(nullif(r.delivery_details->>'cep', ''), postal_code),
        address_line = coalesce(nullif(r.delivery_details->>'street', ''), address_line),
        address_number = coalesce(nullif(r.delivery_details->>'number', ''), address_number),
        complement = nullif(r.delivery_details->>'complement', ''),
        neighborhood = coalesce(nullif(r.delivery_details->>'district', ''), neighborhood),
        city = coalesce(nullif(r.delivery_details->>'city', ''), city),
        reference = nullif(r.delivery_details->>'reference', ''),
        updated_at = now()
      where id = v_customer;
    end if;
  exception when others then
    null;
  end;
  return v_order;
end;
$$;

-- O aceite do pedido da mesa não serve para pedido de casa (e vice-versa).
do $$
declare v_def text;
begin
  select pg_get_functiondef('public.accept_online_order(uuid)'::regprocedure) into v_def;
  if position('channel' in v_def) = 0 then
    v_def := replace(v_def,
      'if r.table_id is null then raise exception',
      'if r.channel <> ''table'' then raise exception ''Pedido de casa: aceite pela tela Delivery.''; end if;
  if r.table_id is null then raise exception');
    execute v_def;
  end if;
end;
$$;

-- ---------------------------------------------------------------- permissões das funções
revoke all on function public.restaurant_open_now(jsonb) from public;
grant execute on function public.restaurant_open_now(jsonb) to anon, authenticated;
revoke all on function public.unaccent_safe(text) from public;
grant execute on function public.unaccent_safe(text) to anon, authenticated;
revoke all on function public.save_home_order_settings(uuid, jsonb) from public, anon;
grant execute on function public.save_home_order_settings(uuid, jsonb) to authenticated;
revoke all on function public.set_home_orders_paused(uuid, boolean) from public, anon;
grant execute on function public.set_home_orders_paused(uuid, boolean) to authenticated;
revoke all on function public.accept_home_order(uuid, integer, boolean) from public, anon;
grant execute on function public.accept_home_order(uuid, integer, boolean) to authenticated;
revoke all on function public.public_place_home_order(uuid, uuid, jsonb) from public;
grant execute on function public.public_place_home_order(uuid, uuid, jsonb) to anon, authenticated;
revoke all on function public.public_home_order(uuid) from public;
grant execute on function public.public_home_order(uuid) to anon, authenticated;
revoke all on function public.public_cancel_home_order(uuid) from public;
grant execute on function public.public_cancel_home_order(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
