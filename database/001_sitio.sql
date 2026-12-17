-- Encontro no Sítio 2026 — estrutura isolada dentro do Supabase existente.
-- Preço individual fixo: R$ 80,00. Não cria outro projeto Supabase.

create table if not exists public.sitio_participants (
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

create table if not exists public.sitio_payments (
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

create table if not exists public.sitio_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.sitio_draws (
  giver_user_id uuid primary key references auth.users(id) on delete cascade,
  receiver_user_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (giver_user_id <> receiver_user_id)
);

create table if not exists public.sitio_webhook_events (
  notification_id text primary key,
  mp_order_id text,
  event_type text,
  signature_valid boolean not null default false,
  processed_at timestamptz not null default now()
);

create index if not exists sitio_participants_status_idx
  on public.sitio_participants(payment_status, created_at);
create index if not exists sitio_payments_user_idx
  on public.sitio_payments(user_id, created_at desc);
create index if not exists sitio_draws_receiver_idx
  on public.sitio_draws(receiver_user_id);

alter table public.sitio_participants enable row level security;
alter table public.sitio_payments enable row level security;
alter table public.sitio_admins enable row level security;
alter table public.sitio_draws enable row level security;
alter table public.sitio_webhook_events enable row level security;

revoke all on public.sitio_participants, public.sitio_payments,
  public.sitio_admins, public.sitio_draws, public.sitio_webhook_events
  from public, anon, authenticated;
grant all on public.sitio_participants, public.sitio_payments,
  public.sitio_admins, public.sitio_draws, public.sitio_webhook_events
  to service_role;

create or replace function public.sitio_run_draw()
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
  lock table public.sitio_draws in exclusive mode;

  if exists (select 1 from public.sitio_draws) then
    raise exception 'O amigo oculto ja foi realizado.';
  end if;

  select array_agg(user_id order by random())
    into v_ids
  from public.sitio_participants
  where payment_status = 'paid';

  v_count := coalesce(array_length(v_ids, 1), 0);
  if v_count < 15 then
    raise exception 'Sao necessarios pelo menos 15 pagamentos confirmados. Atualmente: %.', v_count;
  end if;

  for i in 1..v_count loop
    insert into public.sitio_draws(giver_user_id, receiver_user_id)
    values (v_ids[i], v_ids[case when i = v_count then 1 else i + 1 end]);
  end loop;

  return v_count;
end;
$$;

revoke all on function public.sitio_run_draw() from public, anon, authenticated;
grant execute on function public.sitio_run_draw() to service_role;

comment on table public.sitio_participants is 'Encontro no Sítio 24-12-2026: inscrições e status de acesso. Backend-only.';
comment on table public.sitio_payments is 'Encontro no Sítio: rastreio de ordens Mercado Pago. Backend-only.';
comment on table public.sitio_admins is 'Encontro no Sítio: lista de administradores autorizados. Backend-only.';
comment on table public.sitio_draws is 'Encontro no Sítio: amigo oculto individual. Backend-only.';
comment on table public.sitio_webhook_events is 'Encontro no Sítio: idempotência e auditoria mínima de notificações Mercado Pago. Backend-only.';

-- Depois que a conta administradora estiver criada no Supabase Auth,
-- cadastre-a com o e-mail correto (substitua pelo e-mail confirmado):
-- insert into public.sitio_admins(user_id)
-- select id from auth.users where lower(email)=lower('SEU_EMAIL_ADMIN')
-- on conflict do nothing;
