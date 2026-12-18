-- Cadastro do cliente do cardápio confirmado por e-mail: vale em qualquer celular.
-- - menu_customer_accounts: cadastro por loja (e-mail, nome, WhatsApp, endereços);
-- - menu_login_codes: código de 6 dígitos (só o hash), vale 10 minutos, 5 tentativas;
-- - menu_sessions: "lembrar neste celular" (só o hash do token), 180 dias.
-- O código é gerado aqui e enviado por e-mail pela Edge Function menu-login (chave de serviço);
-- o resto o cardápio chama direto, sem login, sempre com o token.
-- Rodar depois de restaurant_home_orders.sql. Idempotente.

create table if not exists public.menu_customer_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and length(email) between 5 and 120),
  name text not null default '' check (length(name) <= 60),
  phone text not null default '' check (phone ~ '^[0-9]{0,11}$'),
  addresses jsonb not null default '[]' check (jsonb_typeof(addresses) = 'array' and length(addresses::text) <= 6000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, email)
);

create table if not exists public.menu_login_codes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null,
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists menu_login_codes_lookup on public.menu_login_codes(organization_id, email, created_at desc);

create table if not exists public.menu_sessions (
  token_hash text primary key,
  account_id uuid not null references public.menu_customer_accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '180 days'
);
create index if not exists menu_sessions_account on public.menu_sessions(account_id);

-- Só as funções abaixo mexem nessas tabelas.
alter table public.menu_customer_accounts enable row level security;
alter table public.menu_login_codes enable row level security;
alter table public.menu_sessions enable row level security;
revoke all on public.menu_customer_accounts, public.menu_login_codes, public.menu_sessions from anon, authenticated;

create or replace function public.menu_hash(p_text text)
returns text
language sql immutable
set search_path = public, extensions
as $$ select encode(extensions.digest(p_text, 'sha256'), 'hex') $$;

create or replace function public.menu_email_ok(p_email text)
returns boolean
language sql immutable
as $$ select p_email ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' and length(p_email) <= 120 $$;

-- Gera o código e devolve para a Edge Function mandar por e-mail. Só a chave de serviço chama.
create or replace function public.menu_login_start(p_org uuid, p_email text)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_code text;
  v_store text;
begin
  if not public.menu_email_ok(v_email) then raise exception 'Confira o e-mail.'; end if;
  select coalesce(nullif(btrim(o.trade_name), ''), o.name) into v_store
    from organizations o where o.id = p_org and o.segment = 'restaurant';
  if v_store is null then raise exception 'Cardápio não encontrado.'; end if;
  if not public.has_module(p_org, 'unyx_pos') then raise exception 'Este cardápio não recebe pedidos.'; end if;

  if (select count(*) from menu_login_codes where organization_id = p_org and email = v_email and created_at > now() - interval '10 minutes') >= 3
     or (select count(*) from menu_login_codes where organization_id = p_org and email = v_email and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Muitos códigos pedidos para este e-mail. Espere alguns minutos e tente de novo.';
  end if;
  if (select count(*) from menu_login_codes where organization_id = p_org and created_at > now() - interval '1 hour') >= 200 then
    raise exception 'Muitos pedidos de código agora. Tente de novo daqui a pouco.';
  end if;

  v_code := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
  insert into menu_login_codes (organization_id, email, code_hash, expires_at)
  values (p_org, v_email, public.menu_hash(p_org || ':' || v_email || ':' || v_code), now() + interval '10 minutes');
  delete from menu_login_codes where created_at < now() - interval '2 days';

  return jsonb_build_object('code', v_code, 'store', v_store,
    'returning', exists (select 1 from menu_customer_accounts where organization_id = p_org and email = v_email));
end;
$$;

revoke all on function public.menu_login_start(uuid, text) from public, anon, authenticated;
grant execute on function public.menu_login_start(uuid, text) to service_role;

create or replace function public.menu_account_json(a public.menu_customer_accounts)
returns jsonb
language sql stable
as $$ select jsonb_build_object('email', a.email, 'name', a.name, 'phone', a.phone, 'addresses', a.addresses) $$;

-- Cliente digita o código: cria o cadastro (se ainda não existe) e devolve o token deste celular.
create or replace function public.public_menu_login_verify(p_org uuid, p_email text, p_code text)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  c record;
  a public.menu_customer_accounts;
  v_token text;
  v_new boolean := false;
begin
  select * into c from menu_login_codes
   where organization_id = p_org and email = v_email and used_at is null and expires_at > now()
   order by created_at desc limit 1 for update;
  if c.id is null then raise exception 'O código expirou. Peça um novo.'; end if;
  if c.attempts >= 5 then raise exception 'Muitas tentativas. Peça um novo código.'; end if;
  if c.code_hash <> public.menu_hash(p_org || ':' || v_email || ':' || btrim(coalesce(p_code, ''))) then
    update menu_login_codes set attempts = attempts + 1 where id = c.id;
    return jsonb_build_object('error', 'Código errado. Confira no e-mail.');
  end if;
  update menu_login_codes set used_at = now() where id = c.id;

  select * into a from menu_customer_accounts where organization_id = p_org and email = v_email;
  if a.id is null then
    insert into menu_customer_accounts (organization_id, email) values (p_org, v_email) returning * into a;
    v_new := true;
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into menu_sessions (token_hash, account_id) values (public.menu_hash(v_token), a.id);
  delete from menu_sessions where account_id = a.id and expires_at < now();
  return jsonb_build_object('token', v_token, 'new', v_new, 'profile', public.menu_account_json(a));
end;
$$;

create or replace function public.menu_session_account(p_token text)
returns public.menu_customer_accounts
language plpgsql security definer set search_path = public, extensions
as $$
declare a public.menu_customer_accounts;
begin
  update menu_sessions set last_used_at = now()
   where token_hash = public.menu_hash(coalesce(p_token, '')) and expires_at > now();
  select acc.* into a from menu_sessions s join menu_customer_accounts acc on acc.id = s.account_id
   where s.token_hash = public.menu_hash(coalesce(p_token, '')) and s.expires_at > now();
  return a;
end;
$$;
revoke all on function public.menu_session_account(text) from public, anon, authenticated;

create or replace function public.public_menu_profile(p_token text)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare a public.menu_customer_accounts := public.menu_session_account(p_token);
begin
  if a.id is null then return null; end if;
  return public.menu_account_json(a);
end;
$$;

create or replace function public.public_save_menu_profile(p_token text, p_name text, p_phone text, p_addresses jsonb)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  a public.menu_customer_accounts := public.menu_session_account(p_token);
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if a.id is null then raise exception 'Entre de novo com o seu e-mail.'; end if;
  if length(v_phone) > 11 then v_phone := right(v_phone, 11); end if;
  if p_addresses is null or jsonb_typeof(p_addresses) <> 'array' or jsonb_array_length(p_addresses) > 5 or length(p_addresses::text) > 6000 then
    raise exception 'Endereços inválidos.';
  end if;
  update menu_customer_accounts
     set name = left(btrim(coalesce(p_name, '')), 60), phone = v_phone, addresses = p_addresses, updated_at = now()
   where id = a.id
  returning * into a;
  return public.menu_account_json(a);
end;
$$;

create or replace function public.public_menu_logout(p_token text)
returns void
language sql security definer set search_path = public, extensions
as $$ delete from menu_sessions where token_hash = public.menu_hash(coalesce(p_token, '')) $$;

revoke all on function public.public_menu_login_verify(uuid, text, text) from public;
revoke all on function public.public_menu_profile(text) from public;
revoke all on function public.public_save_menu_profile(text, text, text, jsonb) from public;
revoke all on function public.public_menu_logout(text) from public;
grant execute on function public.public_menu_login_verify(uuid, text, text) to anon, authenticated;
grant execute on function public.public_menu_profile(text) to anon, authenticated;
grant execute on function public.public_save_menu_profile(text, text, text, jsonb) to anon, authenticated;
grant execute on function public.public_menu_logout(text) to anon, authenticated;

notify pgrst, 'reload schema';
