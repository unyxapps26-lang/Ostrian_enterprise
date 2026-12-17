-- Adicionais que gastam insumo (ex.: "+ Bacon" gasta 0,03 kg de bacon).
-- No cadastro do item, cada opção pode ter ingredient_id e amount (dentro de products.option_groups).
-- Ao fechar a conta, cada adicional escolhido baixa quantidade do item x amount do insumo.
-- Venda cancelada devolve (mesmo ref_type 'sale_recipe' da ficha técnica).
-- O item da comanda guarda o grupo e o nome da opção; o insumo é buscado no cadastro atual do produto.
-- Rodar depois de restaurant_supplies.sql. Idempotente.

create or replace function public.consume_options_on_close()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare r record; v_qty numeric;
begin
  if new.status <> 'closed' or old.status = 'closed' or new.sale_id is null then return null; end if;
  for r in
    select it.quantity, it.product_name, ch->>'name' as option_name,
           (op->>'ingredient_id')::uuid as ingredient_id, (op->>'amount')::numeric as amount
      from table_order_items it
      join products pr on pr.id = it.product_id
      cross join lateral jsonb_array_elements(case when jsonb_typeof(it.options) = 'array' then it.options else '[]'::jsonb end) ch
      cross join lateral jsonb_array_elements(case when jsonb_typeof(pr.option_groups) = 'array' then pr.option_groups else '[]'::jsonb end) g
      cross join lateral jsonb_array_elements(case when jsonb_typeof(g->'options') = 'array' then g->'options' else '[]'::jsonb end) op
      join products ing on ing.id = nullif(op->>'ingredient_id', '')::uuid
     where it.order_id = new.id and it.status <> 'cancelled' and it.pizza is null
       and g->>'name' = ch->>'group' and op->>'name' = ch->>'name'
       and jsonb_typeof(op->'amount') = 'number' and (op->>'amount')::numeric > 0
       and ing.organization_id = new.organization_id and coalesce(ing.track_inventory, true)
  loop
    v_qty := round(r.quantity * r.amount, 4);
    if v_qty > 0 then
      perform public.supply_move(new.organization_id, r.ingredient_id, -v_qty, 'out',
        'Adicional ' || coalesce(r.option_name, '') || ': ' || coalesce(r.product_name, ''), 'sale_recipe', new.sale_id);
    end if;
  end loop;
  return null;
end;
$$;

drop trigger if exists consume_options_on_close on public.table_orders;
create trigger consume_options_on_close
after update of status on public.table_orders
for each row execute function public.consume_options_on_close();

notify pgrst, 'reload schema';
