-- Custo do prato sempre igual ao da ficha técnica.
-- - Salvou a ficha (ingredientes, quantidades, perda ou rendimento): o custo do prato (products.cost_price) é recalculado;
-- - Mudou o custo de um insumo (compra recebida, cadastro): todos os pratos que usam o insumo são recalculados;
-- - Assim relatórios, PDV (custo do item vendido) e cardápio mostram o mesmo custo da ficha.
-- Custo = soma(quantidade x (1 + perda%) x custo do insumo) / rendimento. Sabor de pizza: pizza inteira no tamanho de fator 1.
-- Rodar depois de restaurant_pizza.sql. Idempotente.

create or replace function public.recipe_refresh_cost(p_recipe uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update products p
     set cost_price = c.cost, updated_at = now()
    from (
      select rc.product_id,
             round(sum(ri.quantity * (1 + ri.waste_pct / 100) * coalesce(ip.cost_price, 0)) / rc.yield_portions, 2) as cost
        from recipes rc
        join recipe_items ri on ri.recipe_id = rc.id
        join products ip on ip.id = ri.ingredient_id
       where rc.id = p_recipe and rc.active
       group by rc.product_id, rc.yield_portions
    ) c
   where p.id = c.product_id and p.cost_price is distinct from c.cost;
$$;
revoke all on function public.recipe_refresh_cost(uuid) from public, anon, authenticated;

-- Ingredientes da ficha mudaram.
create or replace function public.recipe_items_refresh_cost()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.recipe_refresh_cost(coalesce(new.recipe_id, old.recipe_id));
  return null;
end;
$$;

drop trigger if exists recipe_items_refresh_cost on public.recipe_items;
create trigger recipe_items_refresh_cost
after insert or update or delete on public.recipe_items
for each row execute function public.recipe_items_refresh_cost();

-- Rendimento ou ficha reativada.
create or replace function public.recipes_refresh_cost()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.recipe_refresh_cost(new.id);
  return null;
end;
$$;

drop trigger if exists recipes_refresh_cost on public.recipes;
create trigger recipes_refresh_cost
after update of yield_portions, active on public.recipes
for each row execute function public.recipes_refresh_cost();

-- Custo do insumo mudou: recalcula os pratos que usam ele.
-- (Prato com ficha não pode ser insumo de outra ficha, então não há cascata.)
create or replace function public.products_refresh_recipe_costs()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare r uuid;
begin
  if pg_trigger_depth() > 2 then return null; end if;
  for r in select distinct ri.recipe_id from recipe_items ri where ri.ingredient_id = new.id loop
    perform public.recipe_refresh_cost(r);
  end loop;
  return null;
end;
$$;

drop trigger if exists products_refresh_recipe_costs on public.products;
create trigger products_refresh_recipe_costs
after update of cost_price on public.products
for each row
when (old.cost_price is distinct from new.cost_price)
execute function public.products_refresh_recipe_costs();

-- Acerta o custo dos pratos que já têm ficha.
select public.recipe_refresh_cost(id) from public.recipes where active;

notify pgrst, 'reload schema';
