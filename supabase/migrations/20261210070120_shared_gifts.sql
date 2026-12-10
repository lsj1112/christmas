-- Public Christmas recommendations. No accounts, private profiles or seed data.
create table public.gifts (
  id text primary key check (id ~ '^gift-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  food text not null check (char_length(food) between 1 and 40 and food = btrim(food) and food ~ '[^[:space:]]'),
  sender text not null check (char_length(sender) between 1 and 20 and sender = btrim(sender) and sender ~ '[^[:space:]]'),
  wrap text not null check (wrap in ('red', 'green', 'gold')),
  created_at timestamptz not null default clock_timestamp()
);

create index gifts_newest_first on public.gifts (created_at desc, id desc);
alter table public.gifts enable row level security;

revoke all on public.gifts from public, anon, authenticated;
grant select on public.gifts to anon, authenticated;
grant insert (id, food, sender, wrap) on public.gifts to anon, authenticated;
create policy "Read public food gifts" on public.gifts
  for select to anon, authenticated using (true);
create policy "Add a bounded public food gift" on public.gifts
  for insert to anon, authenticated with check (
    id ~ '^gift-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and char_length(food) between 1 and 40 and food = btrim(food) and food ~ '[^[:space:]]'
    and char_length(sender) between 1 and 20 and sender = btrim(sender) and sender ~ '[^[:space:]]'
    and wrap in ('red', 'green', 'gold')
  );

-- This function performs idempotent submission with the caller's privileges.
-- Column grants prevent client-supplied time; no update/delete grant or policy.
create function public.submit_gift(p_id text, p_food text, p_sender text, p_wrap text)
returns setof public.gifts
language plpgsql
security invoker
set search_path = ''
as $$
declare
  stored public.gifts;
begin
  if p_id is null or p_id !~ '^gift-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or p_food is null or char_length(btrim(p_food)) not between 1 and 40 or p_food !~ '[^[:space:]]'
     or p_sender is null or char_length(btrim(p_sender)) not between 1 and 20 or p_sender !~ '[^[:space:]]'
     or p_wrap is null or p_wrap not in ('red', 'green', 'gold') then
    raise exception 'Invalid gift fields' using errcode = '22023';
  end if;

  insert into public.gifts (id, food, sender, wrap)
    values (p_id, btrim(p_food), btrim(p_sender), p_wrap)
    on conflict (id) do nothing
    returning * into stored;

  if stored.id is null then
    select * into strict stored from public.gifts where id = p_id;
  end if;

  if stored.food <> btrim(p_food) or stored.sender <> btrim(p_sender) or stored.wrap <> p_wrap then
    raise exception 'Gift ID already used' using errcode = '23505';
  end if;

  return next stored;
end;
$$;

revoke all on function public.submit_gift(text, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_gift(text, text, text, text) to anon, authenticated;

