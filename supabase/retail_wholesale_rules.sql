-- Atacado/Varejo: regras de venda no atacado por produto (2026-12-18).
-- - wholesale_min_quantity: quantidade mínima por venda no atacado (vazio = sem mínimo).
-- - wholesale_multiple: vender só em múltiplos (ex.: 6 = de 6 em 6). Vazio = qualquer quantidade.
-- Valem quando a venda é de atacado (canal Atacado ou tabela de atacado do cliente); no varejo o produto
-- continua saindo por unidade. Conferido no PDV antes de cobrar. Seguro rodar mais de uma vez.

alter table public.products add column if not exists wholesale_min_quantity numeric(12,3);
alter table public.products add column if not exists wholesale_multiple numeric(12,3);

do $$ begin
  alter table public.products add constraint products_wholesale_min_quantity_check
    check (wholesale_min_quantity is null or wholesale_min_quantity > 0);
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.products add constraint products_wholesale_multiple_check
    check (wholesale_multiple is null or wholesale_multiple > 0);
exception when duplicate_object then null; end $$;
