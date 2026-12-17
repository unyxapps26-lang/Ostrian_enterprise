-- Carga de demonstração 2: fornecedores, insumos, pedidos de compra, cotações e solicitações
-- na empresa de teste RESTAURANTE (809aca21…). Uma transação; só acrescenta.
-- Recebimentos pela função do app (receive_purchase_order): entrada no estoque e contas a pagar.
begin;

select set_config('request.jwt.claims', '{"sub":"35b4c079-5cc4-4cd3-a0ac-23c74d490255","role":"authenticated"}', true);

create temp table demo_ids (tbl text, id uuid) on commit drop;
create temp table demo_stock_before on commit drop as
  select id, stock_quantity from products where organization_id = '809aca21-48fb-4f21-9593-5afdf32b0239';

create function pg_temp.insumo(p_name text, p_unit text, p_cost numeric) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into products (organization_id, name, category, unit, price, cost_price, stock_quantity, active, product_kind,
                        menu_item, track_inventory, allow_fractional_quantity, prep_station, option_groups)
  values ('809aca21-48fb-4f21-9593-5afdf32b0239', p_name, 'Insumos', p_unit, 0, p_cost, 0, true, 'retail',
          false, true, p_unit in ('kg', 'L'), 'none', '[]'::jsonb)
  returning id into v;
  insert into demo_ids values ('products', v);
  return v;
end $$;

create function pg_temp.pid(p_name text) returns uuid language sql as $$
  select id from products where organization_id = '809aca21-48fb-4f21-9593-5afdf32b0239' and name = p_name
$$;

-- Pedido de compra igual ao do app; p_receive: 'all', 'half' ou 'none'.
create function pg_temp.po(p_supplier uuid, p_days_ago int, p_items jsonb, p_status text, p_receive text,
                           p_installments int default 1, p_notes text default null)
returns uuid language plpgsql as $$
declare v_po uuid; v_total numeric; v_items jsonb;
begin
  select round(sum((x->>'quantity')::numeric * (x->>'unit_cost')::numeric), 2) into v_total from jsonb_array_elements(p_items) x;
  insert into purchase_orders (supplier_id, status, expected_date, total_amount, notes, created_by)
  values (p_supplier, 'draft', (now() at time zone 'America/Sao_Paulo')::date - p_days_ago + 2, v_total, p_notes, public.current_profile_id())
  returning id into v_po;
  insert into demo_ids values ('purchase_orders', v_po);
  insert into purchase_order_items (purchase_order_id, product_id, product_name, quantity, unit_cost)
  select v_po, pg_temp.pid(x->>'name'), x->>'name', (x->>'quantity')::numeric, (x->>'unit_cost')::numeric
    from jsonb_array_elements(p_items) x;
  if p_status <> 'draft' then update purchase_orders set status = case when p_status = 'cancelled' then 'cancelled' else 'sent' end where id = v_po; end if;
  if p_receive <> 'none' then
    select jsonb_agg(jsonb_build_object('item_id', i.id,
             'quantity', case when p_receive = 'all' then i.quantity else ceil(i.quantity / 2) end))
      into v_items from purchase_order_items i where i.purchase_order_id = v_po;
    perform public.receive_purchase_order(v_po, v_items, null,
              (now() at time zone 'America/Sao_Paulo')::date - p_days_ago + 7, p_installments);
  end if;
  update purchase_orders set created_at = now() - make_interval(days => p_days_ago, hours => 3) where id = v_po;
  return v_po;
end $$;

do $$
declare
  s_carne uuid; s_horti uuid; s_bebida uuid; s_merc uuid; s_emb uuid;
begin
  if exists (select 1 from suppliers where organization_id = '809aca21-48fb-4f21-9593-5afdf32b0239' and name = 'Frigorífico Boi Nobre') then
    raise exception 'A carga de fornecedores já foi aplicada nesta empresa.';
  end if;

  insert into suppliers (name, document, contact_name, phone, email, notes, active) values
    ('Frigorífico Boi Nobre', '12.345.678/0001-90', 'Sérgio', '(11) 4002-1001', 'pedidos@boinobre.com.br', 'Entrega ter e sex até 10h. Pedido mínimo R$ 500.', true)
    returning id into s_carne;
  insert into suppliers (name, document, contact_name, phone, email, notes, active) values
    ('Hortifrúti Vale Verde', '23.456.789/0001-01', 'Dona Cida', '(11) 98111-2020', null, 'Entrega diária às 7h. Pagamento em 7 dias.', true)
    returning id into s_horti;
  insert into suppliers (name, document, contact_name, phone, email, notes, active) values
    ('Distribuidora Gelada Bebidas', '34.567.890/0001-12', 'Marcelo', '(11) 4003-3030', 'vendas@gelada.com.br', 'Bonificação a cada 20 caixas.', true)
    returning id into s_bebida;
  insert into suppliers (name, document, contact_name, phone, email, notes, active) values
    ('Atacadão Mercearia Paulista', '45.678.901/0001-23', 'Renata', '(11) 4004-4040', 'atendimento@merceariapaulista.com.br', 'Boleto 28 dias.', true)
    returning id into s_merc;
  insert into suppliers (name, document, contact_name, phone, email, notes, active) values
    ('Embalagens Fácil', null, null, '(11) 97000-5050', null, 'Trocado pela Mercearia Paulista em dezembro.', false)
    returning id into s_emb;
  insert into demo_ids values ('suppliers', s_carne), ('suppliers', s_horti), ('suppliers', s_bebida), ('suppliers', s_merc), ('suppliers', s_emb);

  perform pg_temp.insumo('Picanha', 'kg', 79.90);
  perform pg_temp.insumo('Filé mignon', 'kg', 64.50);
  perform pg_temp.insumo('Peito de frango', 'kg', 18.90);
  perform pg_temp.insumo('Batata', 'kg', 5.20);
  perform pg_temp.insumo('Tomate', 'kg', 7.80);
  perform pg_temp.insumo('Alface', 'un', 3.50);
  perform pg_temp.insumo('Arroz', 'kg', 6.20);
  perform pg_temp.insumo('Feijão preto', 'kg', 8.90);
  perform pg_temp.insumo('Óleo de soja', 'L', 7.40);
  perform pg_temp.insumo('Pão de hambúrguer', 'un', 1.10);

  -- pedidos das últimas duas semanas
  perform pg_temp.po(s_carne, 12, '[{"name":"Picanha","quantity":12,"unit_cost":79.9},{"name":"Filé mignon","quantity":8,"unit_cost":64.5},{"name":"Peito de frango","quantity":15,"unit_cost":18.9}]', 'sent', 'all');
  perform pg_temp.po(s_horti, 10, '[{"name":"Batata","quantity":40,"unit_cost":5.2},{"name":"Tomate","quantity":15,"unit_cost":7.8},{"name":"Alface","quantity":30,"unit_cost":3.5}]', 'sent', 'all');
  perform pg_temp.po(s_bebida, 9, '[{"name":"Refrigerante lata","quantity":240,"unit_cost":3.2},{"name":"Água mineral","quantity":120,"unit_cost":1.5}]', 'sent', 'all', 1, 'Inclui 1 caixa bonificada');
  perform pg_temp.po(s_merc, 8, '[{"name":"Arroz","quantity":50,"unit_cost":6.2},{"name":"Feijão preto","quantity":30,"unit_cost":8.9},{"name":"Óleo de soja","quantity":24,"unit_cost":7.4},{"name":"Pão de hambúrguer","quantity":200,"unit_cost":1.1}]', 'sent', 'all', 2);
  perform pg_temp.po(s_horti, 6, '[{"name":"Tomate","quantity":10,"unit_cost":8.4}]', 'cancelled', 'none', 1, 'Cancelado: preço subiu, comprado na feira');
  perform pg_temp.po(s_carne, 5, '[{"name":"Picanha","quantity":10,"unit_cost":81.5},{"name":"Peito de frango","quantity":12,"unit_cost":18.9}]', 'sent', 'all');
  perform pg_temp.po(s_horti, 3, '[{"name":"Batata","quantity":40,"unit_cost":5.2},{"name":"Alface","quantity":30,"unit_cost":3.5}]', 'sent', 'half', 1, 'Faltou metade: entrega do resto amanhã');
  perform pg_temp.po(s_bebida, 2, '[{"name":"Refrigerante lata","quantity":120,"unit_cost":3.25}]', 'sent', 'all');
  perform pg_temp.po(s_merc, 1, '[{"name":"Arroz","quantity":25,"unit_cost":6.2},{"name":"Óleo de soja","quantity":12,"unit_cost":7.4}]', 'sent', 'none');
  perform pg_temp.po(s_carne, 0, '[{"name":"Picanha","quantity":12,"unit_cost":81.5},{"name":"Filé mignon","quantity":6,"unit_cost":64.5}]', 'draft', 'none', 1, 'Conferir com a cozinha antes de enviar');

  -- cotações (picanha em dois fornecedores, uma vencida)
  insert into supplier_quotes (product_id, supplier_id, unit_cost, min_quantity, valid_until, quoted_at, notes) values
    (pg_temp.pid('Picanha'), s_carne, 81.50, 10, current_date + 10, current_date - 2, 'Peça inteira, maturada'),
    (pg_temp.pid('Picanha'), s_merc, 84.90, 5, current_date + 5, current_date - 1, null),
    (pg_temp.pid('Batata'), s_horti, 4.90, 30, current_date + 3, current_date, 'Saco de 30 kg'),
    (pg_temp.pid('Refrigerante lata'), s_bebida, 3.10, 240, current_date + 15, current_date - 3, 'Acima de 10 caixas'),
    (pg_temp.pid('Óleo de soja'), s_merc, 7.20, 12, current_date - 2, current_date - 20, 'Vencida'),
    (pg_temp.pid('Peito de frango'), s_carne, 19.40, 10, current_date + 7, current_date - 1, null);

  insert into purchase_requests (product_id, product_name, quantity, status, notes) values
    (pg_temp.pid('Tomate'), 'Tomate', 12, 'open', 'Molho do fim de semana'),
    (pg_temp.pid('Feijão preto'), 'Feijão preto', 20, 'open', 'Feijoada de sábado'),
    (null, 'Guardanapo de papel', 10, 'open', 'Fardos; acabando no salão');
end $$;

-- tudo o que esta transação criou, para a limpeza
do $$
declare r record;
begin
  for r in
    select c.table_name from information_schema.columns c
     where c.table_schema = 'public' and c.column_name = 'created_at'
       and c.table_name in (select table_name from information_schema.columns where table_schema = 'public' and column_name = 'organization_id')
       and c.table_name in (select table_name from information_schema.columns where table_schema = 'public' and column_name = 'id')
       and c.table_name in (select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE')
  loop
    execute format('insert into demo_ids select %L, id from public.%I where organization_id = %L and created_at = now() and id not in (select id from demo_ids)',
                   r.table_name, r.table_name, '809aca21-48fb-4f21-9593-5afdf32b0239');
  end loop;
  insert into demo_ids select 'supplier_quotes', id from supplier_quotes where supplier_id in (select id from demo_ids where tbl = 'suppliers');
  insert into demo_ids select 'purchase_order_items', id from purchase_order_items where purchase_order_id in (select id from demo_ids where tbl = 'purchase_orders');
end $$;

select json_build_object(
  'ids', (select json_object_agg(tbl, ids) from (select tbl, json_agg(distinct id) ids from demo_ids group by tbl) x),
  'stock_delta', (select json_object_agg(p.id, p.stock_quantity - b.stock_quantity) from products p join demo_stock_before b on b.id = p.id
                   where p.stock_quantity is distinct from b.stock_quantity),
  'summary', json_build_object(
    'orders', (select json_object_agg(status, n) from (select status, count(*) n from purchase_orders where id in (select id from demo_ids where tbl = 'purchase_orders') group by status) s),
    'payables', (select count(*) from payables where purchase_order_id in (select id from demo_ids where tbl = 'purchase_orders')),
    'bought', (select sum(total_amount) from purchase_orders where id in (select id from demo_ids where tbl = 'purchase_orders') and status <> 'cancelled'))
) as result;

commit;
