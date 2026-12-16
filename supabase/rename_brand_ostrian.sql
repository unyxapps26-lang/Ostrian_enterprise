-- Troca do nome do produto: Unyx -> Ostrian.
-- Rode uma vez no SQL Editor do Supabase. As chaves internas (unyx_ops, unyx_ai...) não mudam;
-- só o nome que aparece para o usuário.

update public.modules
set name = 'Ostrian' || substr(name, length('Unyx') + 1)
where name like 'Unyx %';

create or replace function public.guard_organization_segment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.segment is distinct from old.segment and not public.is_platform_admin() then
    raise exception 'O segmento da empresa é definido no cadastro e não pode ser alterado. Fale com o suporte Ostrian.';
  end if;
  return new;
end;
$$;
