-- Preview isolada. Somente a lista de administradores é compartilhada.
-- Encontro no Sítio 2026 — estrutura isolada dentro do Supabase existente.
-- Preço individual fixo: R$ 80,00. Não cria outro projeto Supabase.

create table if not exists public.sitio_preview_participants (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 2 and 120),
  phone text,
  payment_status text not null default 'pending'
    check (payment_status in ('pending','paid','failed','refunded')),
  amount_cents integer not null default 8000 check (amount_cents = 8000),
  currency text not null default 'BRL' check (currency = 'BRL'),
  mp_order_id text unique,
  mp_payment_id text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sitio_preview_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mp_order_id text not null unique,
  status text not null default 'created'
    check (status in ('created','pending','paid','failed','cancelled','refunded')),
  amount_cents integer not null default 8000 check (amount_cents = 8000),
  currency text not null default 'BRL' check (currency = 'BRL'),
  checkout_url text,
  mp_payment_id text,
  raw_status text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz
);

create table if not exists public.sitio_preview_draws (
  giver_user_id uuid primary key references auth.users(id) on delete cascade,
  receiver_user_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (giver_user_id <> receiver_user_id)
);

create table if not exists public.sitio_preview_webhook_events (
  notification_id text primary key,
  mp_order_id text,
  event_type text,
  signature_valid boolean not null default false,
  processed_at timestamptz not null default now()
);

create index if not exists sitio_preview_participants_status_idx
  on public.sitio_preview_participants(payment_status, created_at);
create index if not exists sitio_preview_payments_user_idx
  on public.sitio_preview_payments(user_id, created_at desc);
create index if not exists sitio_preview_draws_receiver_idx
  on public.sitio_preview_draws(receiver_user_id);

alter table public.sitio_preview_participants enable row level security;
alter table public.sitio_preview_payments enable row level security;

alter table public.sitio_preview_draws enable row level security;
alter table public.sitio_preview_webhook_events enable row level security;

revoke all on public.sitio_preview_participants, public.sitio_preview_payments,
  public.sitio_preview_draws, public.sitio_preview_webhook_events
  from public, anon, authenticated;
grant all on public.sitio_preview_participants, public.sitio_preview_payments,
  public.sitio_preview_draws, public.sitio_preview_webhook_events
  to service_role;

create or replace function public.sitio_preview_run_draw()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ids uuid[];
  v_count integer;
  i integer;
begin
  lock table public.sitio_preview_draws in exclusive mode;

  if exists (select 1 from public.sitio_preview_draws) then
    raise exception 'O amigo oculto ja foi realizado.';
  end if;

  select array_agg(user_id order by random())
    into v_ids
  from public.sitio_preview_participants
  where payment_status = 'paid';

  v_count := coalesce(array_length(v_ids, 1), 0);
  if v_count < 15 then
    raise exception 'Sao necessarios pelo menos 15 pagamentos confirmados. Atualmente: %.', v_count;
  end if;

  for i in 1..v_count loop
    insert into public.sitio_preview_draws(giver_user_id, receiver_user_id)
    values (v_ids[i], v_ids[case when i = v_count then 1 else i + 1 end]);
  end loop;

  return v_count;
end;
$$;

revoke all on function public.sitio_preview_run_draw() from public, anon, authenticated;
grant execute on function public.sitio_preview_run_draw() to service_role;

-- Serialize registration and notification changes per participant.
create or replace function public.sitio_preview_attach_order(p_user uuid,p_order text,p_url text)
returns text language plpgsql set search_path='' as $$
declare person public.sitio_preview_participants; active public.sitio_preview_payments;
begin
  select * into strict person from public.sitio_preview_participants where user_id=p_user for update;
  if person.payment_status='paid' then return null; end if;
  select * into active from public.sitio_preview_payments where mp_order_id=person.mp_order_id;
  if active.status='created' then return active.checkout_url; end if;
  if active.status='pending' then return null; end if;
  insert into public.sitio_preview_payments(user_id,mp_order_id,checkout_url) values(p_user,p_order,p_url);
  update public.sitio_preview_participants set mp_order_id=p_order,payment_status='pending',updated_at=now()
    where user_id=p_user;
  return p_url;
end $$;

create or replace function public.sitio_preview_apply_order(p_user uuid,p_order text,p_event text,p_state text,p_raw text)
returns boolean language plpgsql set search_path='' as $$
declare active public.sitio_preview_payments; confirmed public.sitio_preview_payments;
begin
  lock table public.sitio_preview_draws in share mode;
  perform 1 from public.sitio_preview_participants where user_id=p_user for update;
  select * into active from public.sitio_preview_payments where user_id=p_user and mp_order_id=p_order for update;
  if not found then return false; end if;
  insert into public.sitio_preview_webhook_events(notification_id,mp_order_id,event_type,signature_valid)
  values(p_event,p_order,p_raw,true) on conflict do nothing;
  if not found or active.status='refunded'
    or (active.status='paid' and p_state not in ('refunded','cancelled'))
    or (active.status in ('failed','cancelled') and p_state in ('pending','created'))
    or (active.status='pending' and p_state='created') then return false; end if;
  update public.sitio_preview_payments set status=p_state,raw_status=p_raw,updated_at=now(),
    paid_at=case when p_state='paid' then coalesce(paid_at,now()) end where id=active.id;
  select * into confirmed from public.sitio_preview_payments where user_id=p_user and status='paid'
    order by paid_at limit 1;
  if found then
    update public.sitio_preview_participants set payment_status='paid',paid_at=confirmed.paid_at,
      mp_order_id=confirmed.mp_order_id,updated_at=now() where user_id=p_user;
  else
    update public.sitio_preview_participants set paid_at=null,updated_at=now(),
      payment_status=case when p_state='refunded' then 'refunded'
        when p_state in ('failed','cancelled') then 'failed' else 'pending' end
      where user_id=p_user and mp_order_id=p_order;
  end if;
  return true;
end $$;
revoke all on function public.sitio_preview_attach_order(uuid,text,text),public.sitio_preview_apply_order(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.sitio_preview_attach_order(uuid,text,text),public.sitio_preview_apply_order(uuid,text,text,text,text) to service_role;
