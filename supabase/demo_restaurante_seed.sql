-- Carga de demonstração do restaurante de teste (org RESTAURANTE 809aca21…).
-- Uma transação: se algo falhar, nada fica gravado. Só acrescenta dados; nada existente é apagado.
-- As funções do salão rodam como o dono da empresa (auth.uid() pelo request.jwt.claims).
begin;

select set_config('request.jwt.claims', '{"sub":"35b4c079-5cc4-4cd3-a0ac-23c74d490255","role":"authenticated"}', true);
select setseed(0.4242);

create temp table demo_ids (tbl text, id uuid) on commit drop;
create temp table demo_stock_before on commit drop as
  select id, stock_quantity from products where organization_id = '809aca21-48fb-4f21-9593-5afdf32b0239';
create temp table demo_cash_before on commit drop as
  select id, expected_amount from cash_sessions where id = 'b449566e-9f36-413a-9e29-3534f2c1448b';

-- horário local (São Paulo) de hoje + dias para trás
create function pg_temp.at_sp(p_days_ago int, p_h int, p_m int) returns timestamptz language sql as $$
  select (((now() at time zone 'America/Sao_Paulo')::date - p_days_ago) + make_time(p_h, p_m, 0)) at time zone 'America/Sao_Paulo'
$$;

create function pg_temp.pid(p_name text) returns uuid language sql as $$
  select id from products where organization_id = '809aca21-48fb-4f21-9593-5afdf32b0239' and name = p_name
$$;

-- Opções válidas: em cada grupo, o mínimo exigido (sorteado); às vezes um adicional opcional.
create function pg_temp.opts(p_product uuid) returns jsonb language plpgsql as $$
declare g jsonb; v jsonb := '[]'::jsonb; n int;
begin
  for g in select * from jsonb_array_elements(coalesce((select option_groups from products where id = p_product), '[]'::jsonb)) loop
    n := (g->>'min')::int;
    if n = 0 and random() < 0.25 then n := 1; end if;
    if n > 0 then
      v := v || coalesce((select jsonb_agg(o->>'id') from (select o from jsonb_array_elements(g->'options') o order by random() limit n) x), '[]'::jsonb);
    end if;
  end loop;
  return v;
end $$;

create function pg_temp.item(p_name text, p_qty int, p_notes text default null) returns jsonb language sql as $$
  select jsonb_build_object('product_id', pg_temp.pid(p_name), 'variant_id', null, 'quantity', p_qty,
                            'notes', p_notes, 'options', pg_temp.opts(pg_temp.pid(p_name)))
$$;

-- Itens sorteados de uma conta: pratos/lanches + bebidas.
create function pg_temp.random_items(p_guests int, p_lunch boolean) returns jsonb language plpgsql as $$
declare v jsonb := '[]'::jsonb; r record;
begin
  for r in
    select name from unnest(case when p_lunch
      then array['Filé à parmegiana','Frango grelhado','Picanha na chapa','Feijoada','Feijoada','Frango grelhado','X-Salada']
      else array['X-Burguer','X-Salada','X-Bacon','Hot Dog','Picanha na chapa','Filé à parmegiana','BATATA FRIRA'] end) name
    order by random() limit greatest(1, least(4, p_guests))
  loop
    v := v || jsonb_build_array(pg_temp.item(r.name, 1 + (random() < 0.3)::int));
  end loop;
  for r in
    select name from unnest(array['Refrigerante lata','Suco natural','Caipirinha','Água mineral','Refrigerante lata']) name
    order by random() limit greatest(1, least(3, p_guests))
  loop
    v := v || jsonb_build_array(pg_temp.item(r.name, 1 + floor(random() * 2)::int));
  end loop;
  return v;
end $$;

-- Conta completa pelo caminho real: abre, lança, fecha no caixa (venda + baixa de estoque);
-- depois os horários vão para o momento simulado.
create function pg_temp.closed_order(p_table uuid, p_type text, p_customer text, p_guests int, p_items jsonb,
                                     p_fee numeric, p_method text, p_open timestamptz, p_close timestamptz)
returns uuid language plpgsql as $$
declare v_order uuid; v_sale uuid; v_sub numeric; v_total numeric; v_paid numeric; v_pay jsonb;
begin
  v_order := public.open_table_order('4756c5dc-e97a-4027-83e3-4055210cecdb', p_table, null, p_guests, p_customer, p_type,
                                     case when p_type = 'pickup' then '(11) 98888-' || lpad((floor(random()*9999))::text, 4, '0') end,
                                     case when p_type = 'pickup' then p_close end);
  insert into demo_ids values ('table_orders', v_order);
  perform public.add_table_order_items(v_order, p_items);
  select coalesce(sum(round(quantity * unit_price, 2)), 0) into v_sub from table_order_items where order_id = v_order;
  v_total := v_sub + round(v_sub * p_fee / 100, 2);
  v_paid := case when p_method = 'cash' then ceil(v_total / 10) * 10 else v_total end;
  v_pay := jsonb_build_array(jsonb_build_object('method', p_method, 'amount', v_paid, 'change_amount', v_paid - v_total));
  v_sale := public.close_table_order(v_order, 'b449566e-9f36-413a-9e29-3534f2c1448b', '8bb4c534-be98-4b23-9507-26cbdbae7f7f',
                                     'demo-1234', v_pay, p_fee, 0, null);
  update table_orders set opened_at = p_open, closed_at = p_close where id = v_order;
  update table_order_items set
    created_at = p_open + interval '4 minutes',
    started_at = case when station <> 'none' then p_open + interval '7 minutes' end,
    ready_at = case when station <> 'none' then p_open + make_interval(mins => 12 + floor(random() * 22)::int) end,
    delivered_at = p_open + make_interval(mins => 15 + floor(random() * 22)::int)
  where order_id = v_order;
  update sales set sold_at = p_close where id = v_sale;
  update sale_payments set paid_at = p_close where sale_id = v_sale;
  update pos_cash_movements set occurred_at = p_close
   where cash_session_id = 'b449566e-9f36-413a-9e29-3534f2c1448b' and created_at = now() and occurred_at = now();
  return v_order;
end $$;

-- Item de uma comanda aberta, na situação pedida e com o tempo de espera simulado.
create function pg_temp.live_item(p_order uuid, p_name text, p_qty int, p_status text, p_created_ago int,
                                  p_ready_ago int default null, p_notes text default null)
returns void language plpgsql as $$
declare v_item uuid;
begin
  perform public.add_table_order_items(p_order, jsonb_build_array(pg_temp.item(p_name, p_qty, p_notes)));
  -- o item novo é o único da comanda ainda com o horário da transação (os anteriores já foram ajustados)
  select id into v_item from table_order_items
   where order_id = p_order and product_id = pg_temp.pid(p_name) and created_at = now() limit 1;
  if p_status in ('preparing', 'ready', 'delivered') then perform public.set_table_item_status(v_item, 'preparing'); end if;
  if p_status in ('ready', 'delivered') then perform public.set_table_item_status(v_item, 'ready'); end if;
  if p_status = 'delivered' then perform public.set_table_item_status(v_item, 'delivered'); end if;
  update table_order_items set
    created_at = now() - make_interval(mins => p_created_ago),
    started_at = case when p_status <> 'pending' then now() - make_interval(mins => greatest(p_created_ago - 3, 0)) end,
    ready_at = case when p_status in ('ready', 'delivered') then now() - make_interval(mins => coalesce(p_ready_ago, 1)) end,
    delivered_at = case when p_status = 'delivered' then now() - make_interval(mins => greatest(coalesce(p_ready_ago, 1) - 1, 0)) end
  where id = v_item;
end $$;

create function pg_temp.live_order(p_table uuid, p_type text, p_customer text, p_guests int, p_opened_ago int,
                                   p_pickup timestamptz default null)
returns uuid language plpgsql as $$
declare v_order uuid;
begin
  v_order := public.open_table_order('4756c5dc-e97a-4027-83e3-4055210cecdb', p_table, null, p_guests, p_customer, p_type,
                                     case when p_type = 'pickup' then '(11) 97777-1234' end, p_pickup);
  insert into demo_ids values ('table_orders', v_order);
  update table_orders set opened_at = now() - make_interval(mins => p_opened_ago) where id = v_order;
  return v_order;
end $$;

do $$
declare
  v_org uuid := '809aca21-48fb-4f21-9593-5afdf32b0239';
  v_br uuid := '4756c5dc-e97a-4027-83e3-4055210cecdb';
  v_marco uuid := '8bb4c534-be98-4b23-9507-26cbdbae7f7f';
  v_old_hash text;
  v_cozinha uuid := '1709977a-192b-414e-85e1-bba05b0df767';
  v_caixa uuid := '11273888-b047-46e9-840f-43db02cafdf7';
  v_salao uuid; v_bar uuid;
  t3 uuid := '11819dbd-8d0a-436d-826c-e0e9f7923ff2';
  t5 uuid := 'e4577cd4-a949-4127-aab2-da05c6eab0ba';
  t6 uuid := 'a5d8b2ed-23e7-41ab-9a11-722968418ff2';
  t9 uuid := '4a4de17c-2fd2-4de1-8200-de85551d4601';
  t10 uuid := 'e7e41156-a8d1-4336-a3ae-56d20ef8cd13';
  v1 uuid; v2 uuid; v3 uuid; v4 uuid;
  free_tables uuid[];
  d int; k int; v_open timestamptz; v_guests int; v_lunch boolean; v_type text; v_table uuid;
  o uuid; e record; v_sched uuid; v_proc uuid;
begin
  if exists (select 1 from employees where organization_id = v_org and notes = '[demo]') then
    raise exception 'A carga de demonstração já foi aplicada nesta empresa.';
  end if;

  -- Senha de PDV temporária do operador do caixa aberto (a original volta no fim desta transação).
  select pin_hash into v_old_hash from employee_pos_credentials where employee_id = v_marco;
  update employee_pos_credentials set pin_hash = extensions.crypt('demo-1234', extensions.gen_salt('bf')),
         failed_attempts = 0, locked_until = null where employee_id = v_marco;

  -- ------------------------------------------------------------ salão: varanda
  insert into restaurant_tables (organization_id, branch_id, label, area, seats, sort, active) values
    (v_org, v_br, 'V1', 'Varanda', 6, 101, true) returning id into v1;
  insert into restaurant_tables (organization_id, branch_id, label, area, seats, sort, active) values
    (v_org, v_br, 'V2', 'Varanda', 2, 102, true) returning id into v2;
  insert into restaurant_tables (organization_id, branch_id, label, area, seats, sort, active) values
    (v_org, v_br, 'V3', 'Varanda', 8, 103, true) returning id into v3;
  insert into restaurant_tables (organization_id, branch_id, label, area, seats, sort, active) values
    (v_org, v_br, 'V4', 'Varanda', 4, 104, true) returning id into v4;
  insert into demo_ids values ('restaurant_tables', v1), ('restaurant_tables', v2), ('restaurant_tables', v3), ('restaurant_tables', v4);
  free_tables := array[t3, t5, t6, t9, t10, v1, v2, v3, v4];

  -- ------------------------------------------------------------ histórico: 4 dias + manhã de hoje
  for d in 1..4 loop
    for k in 1..14 loop
      v_lunch := k <= 6;
      v_open := pg_temp.at_sp(d, case when v_lunch then 11 else 18 end, 30)
                + make_interval(mins => floor(random() * (case when v_lunch then 170 else 230 end))::int);
      v_guests := 1 + floor(random() * 5)::int;
      v_type := case when k % 7 = 0 then 'counter' when k % 9 = 0 then 'pickup' else 'table' end;
      v_table := case when v_type = 'table' then free_tables[1 + (k % array_length(free_tables, 1))] end;
      perform pg_temp.closed_order(v_table, v_type,
        case when v_type <> 'table' then (array['Pedro','Lia','Marina','Roberto','Sônia','Caio'])[1 + floor(random()*6)::int] end,
        v_guests, pg_temp.random_items(v_guests, v_lunch), case when v_type = 'table' then 10 else 0 end,
        (array['pix','credit_card','debit_card','pix','credit_card','cash'])[1 + floor(random()*6)::int],
        v_open, v_open + make_interval(mins => 35 + floor(random() * 60)::int));
    end loop;
  end loop;
  -- café / primeiras vendas de hoje (antes das 9h)
  for k in 1..4 loop
    v_open := pg_temp.at_sp(0, 7, 20) + make_interval(mins => k * 22);
    perform pg_temp.closed_order(case when k % 2 = 0 then t10 end, case when k % 2 = 0 then 'table' else 'counter' end,
      case when k % 2 = 1 then (array['Pedro','Lia'])[1 + (k / 2)] end, 1 + (k % 2),
      jsonb_build_array(pg_temp.item(case when k % 2 = 0 then 'X-Salada' else 'Hot Dog' end, 1), pg_temp.item('Suco natural', 1)),
      case when k % 2 = 0 then 10 else 0 end, (array['pix','debit_card','cash','credit_card'])[k],
      v_open, v_open + interval '25 minutes');
  end loop;

  -- ------------------------------------------------------------ salão agora
  -- Mesa 3: prato atrasado (35 min) e sucos prontos parados há 9 min
  o := pg_temp.live_order(t3, 'table', null, 4, 55);
  perform pg_temp.live_item(o, 'Filé à parmegiana', 2, 'preparing', 35);
  perform pg_temp.live_item(o, 'Suco natural', 2, 'ready', 20, 9);
  perform pg_temp.live_item(o, 'Água mineral', 1, 'delivered', 50, 48);
  -- Mesa 5: pedido recém-chegado na cozinha
  o := pg_temp.live_order(t5, 'table', null, 2, 25);
  perform pg_temp.live_item(o, 'X-Burguer', 1, 'pending', 8);
  perform pg_temp.live_item(o, 'X-Bacon', 1, 'pending', 8, null, 'Sem cebola');
  perform pg_temp.live_item(o, 'Refrigerante lata', 2, 'delivered', 22, 20);
  -- Mesa 6: tudo servido, pediu a conta
  o := pg_temp.live_order(t6, 'table', null, 6, 80);
  perform pg_temp.live_item(o, 'Picanha na chapa', 2, 'delivered', 70, 45);
  perform pg_temp.live_item(o, 'Feijoada', 2, 'delivered', 70, 48);
  perform pg_temp.live_item(o, 'Caipirinha', 3, 'delivered', 75, 66);
  perform public.update_table_order(o, null, null, null, true);
  -- Mesa 9: preparando (12 min) e drink na fila
  o := pg_temp.live_order(t9, 'table', null, 3, 15);
  perform pg_temp.live_item(o, 'Feijoada', 2, 'preparing', 12);
  perform pg_temp.live_item(o, 'Caipirinha', 1, 'pending', 4);
  -- V1: picanha pronta agora, resto servido
  o := pg_temp.live_order(v1, 'table', null, 5, 40);
  perform pg_temp.live_item(o, 'Picanha na chapa', 2, 'ready', 30, 3);
  perform pg_temp.live_item(o, 'BATATA FRIRA', 1, 'delivered', 32, 20);
  perform pg_temp.live_item(o, 'Refrigerante lata', 3, 'delivered', 36, 34);
  -- V2: acabou de sentar
  o := pg_temp.live_order(v2, 'table', null, 2, 5);
  perform pg_temp.live_item(o, 'Frango grelhado', 1, 'pending', 2);
  perform pg_temp.live_item(o, 'Suco natural', 1, 'pending', 2);
  -- Balcão (2) e retiradas (2: uma no horário, outra atrasada)
  o := pg_temp.live_order(null, 'counter', 'Pedro', 1, 7);
  perform pg_temp.live_item(o, 'Hot Dog', 2, 'pending', 6);
  o := pg_temp.live_order(null, 'counter', 'Lia', 1, 20);
  perform pg_temp.live_item(o, 'X-Salada', 1, 'preparing', 18);
  o := pg_temp.live_order(null, 'pickup', 'Marina', 1, 10, now() + interval '40 minutes');
  perform pg_temp.live_item(o, 'Feijoada', 1, 'pending', 9);
  o := pg_temp.live_order(null, 'pickup', 'Roberto', 1, 45, now() - interval '10 minutes');
  perform pg_temp.live_item(o, 'X-Bacon', 1, 'ready', 40, 12);

  -- pedidos pelo celular aguardando aceite e chamados das mesas
  insert into restaurant_online_orders (organization_id, branch_id, table_id, table_label, customer_name, items, total, status, created_at)
  values (v_org, v_br, t5, 'Mesa 5', 'Camila', jsonb_build_array(jsonb_build_object('product_id', pg_temp.pid('BATATA FRIRA'),
          'quantity', 1, 'notes', null, 'name', 'BATATA FRIRA', 'option_names', '[]'::jsonb, 'unit_price', 35)), 35, 'pending', now() - interval '3 minutes'),
         (v_org, v_br, t9, 'Mesa 9', null, jsonb_build_array(jsonb_build_object('product_id', pg_temp.pid('Caipirinha'),
          'quantity', 2, 'notes', 'Pouco gelo', 'name', 'Caipirinha', 'option_names', '["Cachaça"]'::jsonb, 'unit_price', 24)), 48, 'pending', now() - interval '7 minutes');
  insert into restaurant_table_calls (organization_id, branch_id, table_id, table_label, kind, created_at) values
    (v_org, v_br, v1, 'Mesa V1', 'waiter', now() - interval '6 minutes'),
    (v_org, v_br, t3, 'Mesa 3', 'waiter', now() - interval '1 minutes');

  insert into demo_ids select 'restaurant_online_orders', id from restaurant_online_orders
   where organization_id = v_org and created_at in (now() - interval '3 minutes', now() - interval '7 minutes');
  insert into demo_ids select 'restaurant_table_calls', id from restaurant_table_calls
   where organization_id = v_org and created_at in (now() - interval '6 minutes', now() - interval '1 minutes');

  -- reservas de hoje (as futuras pela função do app; a atrasada direto, porque já passou do horário)
  perform public.save_reservation(null, v_br, 'Família Oliveira', '(11) 95555-0101', 8, pg_temp.at_sp(0, 12, 0), v3, 'Aniversário do avô');
  perform public.save_reservation(null, v_br, 'Empresa Atlas', '(11) 95555-0202', 4, pg_temp.at_sp(0, 12, 30), v4, null);
  perform public.save_reservation(null, v_br, 'Marcos e Bia', '(11) 95555-0303', 2, pg_temp.at_sp(0, 20, 0), t10, 'Mesa reservada perto da janela');
  perform public.save_reservation(null, v_br, 'Júlia Ramos', '(11) 95555-0404', 10, pg_temp.at_sp(0, 20, 30), null, 'Juntar mesas');
  insert into restaurant_reservations (organization_id, branch_id, table_id, customer_name, customer_phone, party_size, reserved_for, status, created_by_name)
  values (v_org, v_br, null, 'Carla Nunes', '(11) 95555-0505', 2, pg_temp.at_sp(0, 9, 0), 'booked', 'RESTAURANTE');
  insert into demo_ids select 'restaurant_reservations', id from restaurant_reservations where organization_id = v_org and created_at = now();

  -- ------------------------------------------------------------ equipe
  insert into sectors (organization_id, branch_id, name, description, active) values
    (v_org, v_br, 'Salão', 'Garçons e atendimento', true) returning id into v_salao;
  insert into sectors (organization_id, branch_id, name, description, active) values
    (v_org, v_br, 'Bar', 'Bebidas e drinks', true) returning id into v_bar;
  insert into demo_ids values ('sectors', v_salao), ('sectors', v_bar);

  for e in
    select * from (values
      ('Ana Souza', 'Garçonete', v_salao, 8, 16, 'trabalhando', 0, null::text),
      ('Bruno Lima', 'Garçom', v_salao, 8, 16, 'em_intervalo', 0, 'Intervalo de 15 min'),
      ('Carla Mendes', 'Garçonete', v_salao, 11, 19, 'aguardando_evento', 0, null),
      ('Thiago Martins', 'Gerente de salão', v_salao, 9, 17, 'trabalhando', 0, null),
      ('Felipe Rocha', 'Cozinheiro', v_cozinha, 7, 15, 'trabalhando', 0, null),
      ('Juliana Alves', 'Auxiliar de cozinha', v_cozinha, 7, 15, 'alerta_critico', 25, 'Não chegou: 2h20 de atraso'),
      ('Rafael Costa', 'Bartender', v_bar, 17, 23, 'aguardando_evento', 0, null),
      ('Patrícia Gomes', 'Caixa', v_caixa, 8, 16, 'trabalhando', 0, null),
      ('Lucas Ferreira', 'Auxiliar de limpeza', v_salao, 6, 9, 'finalizado', 0, 'Turno encerrado')
    ) x(name, role, sector, h_in, h_out, status, delay, reason)
  loop
    insert into employees (organization_id, branch_id, sector_id, name, role, active, notes)
    values (v_org, v_br, e.sector, e.name, e.role, true, '[demo]') returning id into o;
    insert into demo_ids values ('employees', o);
    insert into schedules (organization_id, branch_id, employee_id, work_date, start_time, break_start, break_end, end_time, status)
    values (v_org, v_br, o, (now() at time zone 'America/Sao_Paulo')::date, make_time(e.h_in, 0, 0),
            make_time(e.h_in + 3, 0, 0), make_time(e.h_in + 3, 15, 0), make_time(e.h_out, 0, 0), 'scheduled')
    returning id into v_sched;
    insert into demo_ids values ('schedules', v_sched);
    insert into operational_status (organization_id, branch_id, employee_id, schedule_id, current_status, priority_level, delay_minutes, status_reason)
    values (v_org, v_br, o, v_sched, e.status::operational_status_type,
            case e.status when 'alerta_critico' then 100 when 'em_intervalo' then 50 else 10 end, e.delay, e.reason);
  end loop;

  -- ------------------------------------------------------------ rotinas, anotações e clientes
  insert into checklist_procedures (organization_id, branch_id, sector_id, title, category, frequency, estimated_minutes, owner_role, due_time, checklist_items, active, evidence_required, requires_approval)
  values (v_org, v_br, v_cozinha, 'Abertura da cozinha', 'Abertura', 'daily', 20, 'Cozinheiro', '10:30',
          array['Ligar coifa e fornos', 'Conferir temperatura das geladeiras', 'Separar mise en place do almoço', 'Conferir validade dos insumos'], true, false, false)
  returning id into v_proc;
  insert into demo_ids values ('checklist_procedures', v_proc);
  insert into checklist_runs (organization_id, procedure_id, branch_id, status, checked_items, item_results, started_at, completed_at, due_at, approval_status)
  values (v_org, v_proc, v_br, 'completed',
          array['Ligar coifa e fornos', 'Conferir temperatura das geladeiras', 'Separar mise en place do almoço', 'Conferir validade dos insumos'],
          '[]'::jsonb, pg_temp.at_sp(0, 7, 5), pg_temp.at_sp(0, 7, 30), pg_temp.at_sp(0, 10, 30), 'not_required')
  returning id into o;
  insert into demo_ids values ('checklist_runs', o);

  insert into checklist_procedures (organization_id, branch_id, sector_id, title, category, frequency, estimated_minutes, owner_role, due_time, checklist_items, active, evidence_required, requires_approval)
  values (v_org, v_br, v_salao, 'Montagem do salão', 'Abertura', 'daily', 15, 'Garçom', '11:00',
          array['Mesas limpas e alinhadas', 'Cardápios e QR nas mesas', 'Talheres e guardanapos repostos'], true, false, false)
  returning id into v_proc;
  insert into demo_ids values ('checklist_procedures', v_proc);
  insert into checklist_procedures (organization_id, branch_id, sector_id, title, category, frequency, estimated_minutes, owner_role, due_time, checklist_items, active, evidence_required, requires_approval)
  values (v_org, v_br, v_bar, 'Fechamento do bar', 'Fechamento', 'daily', 20, 'Bartender', '23:30',
          array['Contar garrafas abertas', 'Limpar máquina de gelo', 'Lançar quebras'], true, false, false)
  returning id into v_proc;
  insert into demo_ids values ('checklist_procedures', v_proc);

  insert into operational_notes (organization_id, branch_id, sector_id, title, content, category, priority, status, due_at, active)
  values (v_org, v_br, v_cozinha, 'Fornecedor de carnes atrasou', 'Entrega da picanha chega só às 11h. Avisar o salão se faltar.', 'fornecedor', 'high', 'open', pg_temp.at_sp(0, 11, 0), true)
  returning id into o;
  insert into demo_ids values ('operational_notes', o);
  insert into operational_notes (organization_id, branch_id, sector_id, title, content, category, priority, status, due_at, active)
  values (v_org, v_br, v_salao, 'Ar-condicionado da varanda pingando', 'Chamar técnico; enquanto isso, evitar a mesa V4.', 'manutencao', 'normal', 'open', null, true)
  returning id into o;
  insert into demo_ids values ('operational_notes', o);

  insert into customers (organization_id, branch_id, customer_code, name, phone, status, notes)
  values (v_org, v_br, '9001', 'Família Oliveira', '(11) 95555-0101', 'active', 'Cliente frequente, gosta da varanda'),
         (v_org, v_br, '9002', 'Empresa Atlas', '(11) 95555-0202', 'active', 'Almoço de equipe às quintas'),
         (v_org, v_br, '9003', 'Júlia Ramos', '(11) 95555-0404', 'active', null),
         (v_org, v_br, '9004', 'Marcos Pereira', '(11) 95555-0303', 'active', 'Alérgico a camarão');
  insert into demo_ids select 'customers', id from customers where organization_id = v_org and customer_code in ('9001','9002','9003','9004') and created_at = now();

  -- senha original do operador de volta
  update employee_pos_credentials set pin_hash = v_old_hash, failed_attempts = 0, locked_until = null where employee_id = v_marco;
end $$;

-- Tudo o que esta transação criou (vendas, pagamentos, movimentos, estoque, auditoria...), para a limpeza.
do $$
declare r record; v_has_org boolean;
begin
  for r in
    select c.table_name from information_schema.columns c
     where c.table_schema = 'public' and c.column_name = 'created_at'
       and c.table_name in (select table_name from information_schema.columns where table_schema = 'public' and column_name = 'organization_id')
       and c.table_name in (select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE')
       and c.table_name not in ('table_order_items')
       and c.table_name in (select table_name from information_schema.columns where table_schema = 'public' and column_name = 'id')
  loop
    execute format('insert into demo_ids select %L, id from public.%I where organization_id = %L and created_at = now() and id not in (select id from demo_ids)',
                   r.table_name, r.table_name, '809aca21-48fb-4f21-9593-5afdf32b0239');
  end loop;
end $$;

select json_build_object(
  'ids', (select json_object_agg(tbl, ids) from (select tbl, json_agg(id) ids from demo_ids group by tbl) x),
  'stock_delta', (select json_object_agg(p.id, p.stock_quantity - b.stock_quantity) from products p join demo_stock_before b on b.id = p.id
                   where p.stock_quantity is distinct from b.stock_quantity),
  'cash_delta', (select c.expected_amount - b.expected_amount from cash_sessions c join demo_cash_before b on b.id = c.id),
  'summary', json_build_object(
     'closed_orders', (select count(*) from table_orders where id in (select id from demo_ids where tbl = 'table_orders') and status = 'closed'),
     'open_orders', (select count(*) from table_orders where id in (select id from demo_ids where tbl = 'table_orders') and status in ('open','bill_requested')),
     'sales_total', (select sum(total_amount) from sales where id in (select id from demo_ids where tbl = 'sales')))
) as result;

commit;
