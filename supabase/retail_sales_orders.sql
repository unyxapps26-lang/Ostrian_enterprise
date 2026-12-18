-- Atacado/Varejo — Fase 3: pedido de venda (2026-12-18).
-- O orçamento vira pedido no mesmo registro (quotes), com o mesmo número. Etapas em quotes.order_status:
--   awaiting_credit (aguardando liberação de crédito) → approved (liberado para separar) → picking (em separação)
--   → checked (conferido) → invoiced (faturado: virou venda no PDV) → delivered (entregue);  cancelled em qualquer
--   etapa antes de faturar.
-- - order_payment: 'cash' (paga na hora) ou 'credit' (a prazo). A prazo confere o crédito do cliente
--   (customer_credit: limite, em aberto e vencidos). Problema de crédito = aguardando liberação, que só
--   proprietário, administrador ou gerente libera.
-- - Faturar: o pedido abre no PDV; a venda concluída chama mark_sales_order_invoiced (liga sale_id).
-- - order_history: cada mudança de etapa {status, at, by, note}. Também vai para audit_logs.
-- Seguro rodar mais de uma vez.

alter table public.quotes add column if not exists order_status text;
alter table public.quotes add column if not exists order_payment text;
alter table public.quotes add column if not exists ordered_at timestamptz;
alter table public.quotes add column if not exists order_status_at timestamptz;
alter table public.quotes add column if not exists sale_id uuid;
alter table public.quotes add column if not exists delivery_id uuid;
alter table public.quotes add column if not exists order_history jsonb not null default '[]'::jsonb;
-- Crédito liberado pelo gerente: vale para faturar este pedido a prazo até este valor (create_receivables aceita).
alter table public.quotes add column if not exists credit_released_at timestamptz;
alter table public.quotes add column if not exists credit_released_amount numeric(12,2);

do $$ begin
  alter table public.quotes add constraint quotes_order_status_check check (
    order_status is null or order_status in ('awaiting_credit', 'approved', 'picking', 'checked', 'invoiced', 'delivered', 'cancelled')
  );
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.quotes add constraint quotes_order_payment_check check (order_payment is null or order_payment in ('cash', 'credit'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.quotes add constraint quotes_sale_id_fkey foreign key (sale_id) references public.sales(id) on delete set null;
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.quotes add constraint quotes_delivery_id_fkey foreign key (delivery_id) references public.delivery_orders(id) on delete set null;
exception when duplicate_object then null; end $$;

create index if not exists idx_quotes_org_order_status on public.quotes (organization_id, order_status) where order_status is not null;

-- ---------------------------------------------------------------- helpers
create or replace function public.sales_order_log(p_quote uuid, p_org uuid, p_from text, p_to text, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile uuid;
  v_name text;
begin
  select id, name into v_profile, v_name from user_profiles
   where auth_user_id = auth.uid() and organization_id = p_org limit 1;

  update quotes
     set order_status = p_to,
         order_status_at = now(),
         order_history = coalesce(order_history, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
           'status', p_to, 'at', now(), 'by', v_name, 'note', nullif(btrim(coalesce(p_note, '')), '')
         ))
   where id = p_quote;

  insert into audit_logs (organization_id, user_id, action, entity_type, entity_id, old_value, new_value)
  values (p_org, v_profile, 'sales_order_status', 'quotes', p_quote,
          jsonb_build_object('order_status', p_from),
          jsonb_build_object('order_status', p_to, 'note', nullif(btrim(coalesce(p_note, '')), '')));
end;
$$;

revoke all on function public.sales_order_log(uuid, uuid, text, text, text) from public, anon, authenticated;

create or replace function public.can_release_credit()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from user_profiles
     where auth_user_id = auth.uid()
       and organization_id = public.current_organization_id()
       and active
       and role in ('owner', 'admin', 'branch_manager')
  );
$$;

revoke all on function public.can_release_credit() from public, anon;
grant execute on function public.can_release_credit() to authenticated;

-- ---------------------------------------------------------------- orçamento → pedido
create or replace function public.convert_quote_to_order(p_quote uuid, p_payment text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_quote quotes%rowtype;
  v_credit jsonb;
  v_problem text;
  v_limit numeric;
  v_open numeric;
  v_overdue numeric;
  v_status text;
begin
  if v_org is null or not public.has_permission('pos_sales') then
    raise exception 'Sem permissão para criar pedidos de venda.';
  end if;
  if p_payment is null or p_payment not in ('cash', 'credit') then
    raise exception 'Escolha se o pedido é pago na hora ou a prazo.';
  end if;

  select * into v_quote from quotes where id = p_quote and organization_id = v_org for update;
  if not found then raise exception 'Orçamento não encontrado.'; end if;
  if v_quote.order_status is not null then raise exception 'Este orçamento já virou o pedido %.', v_quote.number; end if;
  if v_quote.status in ('rejected', 'expired') then raise exception 'Orçamento recusado ou vencido não vira pedido.'; end if;
  if not exists (select 1 from quote_items where quote_id = p_quote) then raise exception 'O orçamento não tem itens.'; end if;

  if p_payment = 'credit' then
    if v_quote.customer_id is null then
      raise exception 'Pedido a prazo precisa de um cliente cadastrado (com limite de crédito).';
    end if;
    v_credit := public.customer_credit(v_quote.customer_id);
    v_limit := coalesce((v_credit->>'credit_limit')::numeric, 0);
    v_open := coalesce((v_credit->>'open_amount')::numeric, 0);
    v_overdue := coalesce((v_credit->>'overdue_amount')::numeric, 0);
    if v_limit <= 0 then
      v_problem := 'cliente sem limite de crédito';
    elsif v_overdue > 0 then
      v_problem := 'cliente com ' || to_char(v_overdue, 'FM999G999G990D00') || ' vencidos';
    elsif v_quote.total_amount > (v_limit - v_open) + 0.005 then
      v_problem := 'limite insuficiente (disponível ' || to_char(greatest(0, v_limit - v_open), 'FM999G999G990D00') || ')';
    end if;
  end if;

  v_status := case when v_problem is null then 'approved' else 'awaiting_credit' end;

  update quotes
     set status = 'approved',
         order_payment = p_payment,
         ordered_at = now()
   where id = p_quote;

  perform public.sales_order_log(p_quote, v_org, null, v_status,
    case when v_problem is null then 'Pedido criado' else 'Crédito: ' || v_problem end);

  return v_status;
end;
$$;

revoke all on function public.convert_quote_to_order(uuid, text) from public, anon;
grant execute on function public.convert_quote_to_order(uuid, text) to authenticated;

-- ---------------------------------------------------------------- mudar etapa
create or replace function public.set_sales_order_status(p_quote uuid, p_status text, p_note text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_from text;
  v_ok boolean;
begin
  if v_org is null or not public.has_permission('pos_sales') then
    raise exception 'Sem permissão para mexer em pedidos de venda.';
  end if;

  select order_status into v_from from quotes where id = p_quote and organization_id = v_org for update;
  if not found or v_from is null then raise exception 'Pedido não encontrado.'; end if;

  v_ok := case
    when v_from = 'awaiting_credit' and p_status in ('approved', 'cancelled') then true
    when v_from = 'approved' and p_status in ('picking', 'cancelled') then true
    when v_from = 'picking' and p_status in ('checked', 'approved', 'cancelled') then true
    when v_from = 'checked' and p_status in ('picking', 'cancelled') then true
    when v_from = 'invoiced' and p_status = 'delivered' then true
    else false
  end;
  if not v_ok then
    raise exception 'Não dá para passar o pedido de "%" para "%".', v_from, p_status;
  end if;

  if v_from = 'awaiting_credit' and p_status = 'approved' then
    if not public.can_release_credit() then
      raise exception 'Só proprietário, administrador ou gerente libera crédito.';
    end if;
    if nullif(btrim(coalesce(p_note, '')), '') is null then
      raise exception 'Diga por que o crédito foi liberado.';
    end if;
    update quotes set credit_released_at = now(), credit_released_amount = total_amount where id = p_quote;
  end if;

  if p_status = 'cancelled' and nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception 'Diga o motivo do cancelamento.';
  end if;

  perform public.sales_order_log(p_quote, v_org, v_from, p_status, p_note);
  return p_status;
end;
$$;

revoke all on function public.set_sales_order_status(uuid, text, text) from public, anon;
grant execute on function public.set_sales_order_status(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------- faturado no PDV
create or replace function public.mark_sales_order_invoiced(p_quote uuid, p_sale uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_from text;
begin
  if v_org is null or not (public.has_permission('pos_sell') or public.has_permission('pos_sales')) then
    raise exception 'Sem permissão para faturar pedidos.';
  end if;
  select order_status into v_from from quotes where id = p_quote and organization_id = v_org for update;
  if not found or v_from is null then raise exception 'Pedido não encontrado.'; end if;
  if v_from not in ('approved', 'picking', 'checked') then
    raise exception 'O pedido precisa estar liberado para ser faturado (está em "%").', v_from;
  end if;
  if not exists (select 1 from sales where id = p_sale and organization_id = v_org and status = 'completed') then
    raise exception 'Venda não encontrada.';
  end if;

  update quotes set sale_id = p_sale where id = p_quote;
  perform public.sales_order_log(p_quote, v_org, v_from, 'invoiced', 'Faturado no PDV');
end;
$$;

revoke all on function public.mark_sales_order_invoiced(uuid, uuid) from public, anon;
grant execute on function public.mark_sales_order_invoiced(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- entrega ligada ao pedido
create or replace function public.link_sales_order_delivery(p_quote uuid, p_delivery uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
begin
  if v_org is null or not public.has_permission('pos_sales') then
    raise exception 'Sem permissão.';
  end if;
  if not exists (select 1 from delivery_orders where id = p_delivery and organization_id = v_org) then
    raise exception 'Entrega não encontrada.';
  end if;
  update quotes set delivery_id = p_delivery
   where id = p_quote and organization_id = v_org and order_status = 'invoiced';
  if not found then raise exception 'Só pedido faturado vai para entrega.'; end if;
end;
$$;

revoke all on function public.link_sales_order_delivery(uuid, uuid) from public, anon;
grant execute on function public.link_sales_order_delivery(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- crediário: aceita o pedido com crédito liberado
-- Igual à versão anterior; a única diferença é que, quando a venda é de um pedido com crédito liberado pelo
-- gerente (e o valor cabe no liberado), limite, vencidos e limite excedido não barram o lançamento.
create or replace function public.create_receivables(p_customer uuid, p_amount numeric, p_installments integer default 1, p_first_due date default null::date, p_interval_days integer default 30, p_description text default null::text, p_sale uuid default null::uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_org uuid := public.current_organization_id();
  v_cust public.customers%rowtype;
  v_open numeric;
  v_overdue numeric;
  v_each numeric;
  v_rest numeric;
  v_n integer := greatest(1, coalesce(p_installments, 1));
  v_first date := coalesce(p_first_due, current_date + coalesce(
    (select payment_terms_days from public.customers where id = p_customer), 30));
  v_released boolean := false;
  i integer;
begin
  if v_org is null or not (public.has_permission('pos_sales') or public.has_permission('customers') or public.has_permission('pos_sell')) then
    raise exception 'Sem permissao.';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Informe o valor.'; end if;

  select * into v_cust from public.customers where id = p_customer and organization_id = v_org;
  if not found then raise exception 'Cliente nao encontrado.'; end if;
  if v_cust.status is not null and v_cust.status <> 'active' then raise exception 'Cliente inativo.'; end if;

  if p_sale is not null then
    select exists (
      select 1 from public.quotes q
       where q.sale_id = p_sale
         and q.organization_id = v_org
         and q.customer_id = p_customer
         and q.credit_released_at is not null
         and p_amount <= coalesce(q.credit_released_amount, 0) + 0.005
    ) into v_released;
  end if;

  select coalesce(sum(amount - paid_amount), 0),
         coalesce(sum(amount - paid_amount) filter (where due_date < current_date), 0)
  into v_open, v_overdue
  from public.receivables where customer_id = p_customer and status = 'open';

  if not v_released then
    if v_cust.credit_limit <= 0 then
      raise exception 'Este cliente nao tem limite de credito. Defina o limite no cadastro.';
    end if;
    if v_overdue > 0 then
      raise exception 'Cliente inadimplente: ha R$ % vencidos. Regularize antes de vender a prazo.', v_overdue;
    end if;
    if v_open + p_amount > v_cust.credit_limit then
      raise exception 'Limite de credito excedido: limite R$ %, em aberto R$ %, nova venda R$ %.',
        v_cust.credit_limit, v_open, p_amount;
    end if;
  end if;

  v_each := trunc(p_amount / v_n, 2);
  v_rest := p_amount - v_each * v_n;
  for i in 1 .. v_n loop
    insert into public.receivables (organization_id, customer_id, sale_id, description, installment_no,
                                    installments_total, amount, due_date, created_by)
    values (v_org, p_customer, p_sale, p_description, i, v_n,
            case when i = v_n then v_each + v_rest else v_each end,
            v_first + (i - 1) * coalesce(p_interval_days, 30), public.current_profile_id());
  end loop;

  return v_n;
end;
$function$;
