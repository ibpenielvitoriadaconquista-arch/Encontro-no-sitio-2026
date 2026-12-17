-- Isolated manual receipts. The old order records remain intact.
create table public.sitio_preview_receipts (
  participant uuid primary key references public.sitio_preview_participants(user_id),
  confirmed_by uuid not null,
  confirmed_at timestamptz not null default now(),
  amount_cents int not null default 8000 check(amount_cents=8000)
);
alter table public.sitio_preview_receipts enable row level security;
revoke all on public.sitio_preview_receipts from public,anon,authenticated;
create function public.sitio_preview_portal(action text, participant_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  profile jsonb;
  manager boolean;
  person public.sitio_preview_participants;
  friend text;
  stamp timestamptz;
  result jsonb;
begin
  select raw_user_meta_data into profile from auth.users
    where id=actor and email_confirmed_at is not null and deleted_at is null
    and (banned_until is null or banned_until<now());
  if not found then raise insufficient_privilege; end if;
  select exists(select from public.sitio_admins where user_id=actor) into manager;
  if action='status' then
    insert into public.sitio_preview_participants(user_id,full_name,phone)
      values(actor,case when length(trim(profile->>'full_name'))>=2 then left(trim(profile->>'full_name'),120)
        when length(trim(profile->>'name'))>=2 then left(trim(profile->>'name'),120) else 'Participante' end,
        left(profile->>'phone',30)) on conflict do nothing;
    select * into strict person from public.sitio_preview_participants where user_id=actor;
    return jsonb_build_object('participant',jsonb_build_object('full_name',person.full_name,
      'payment_status',person.payment_status,'paid_at',person.paid_at),'is_admin',manager,
      'drawn',person.payment_status='paid' and exists(select from public.sitio_preview_draws where giver_user_id=actor));
  elsif action='friend' then
    if not exists(select from public.sitio_preview_participants where user_id=actor and payment_status='paid')
      then raise insufficient_privilege; end if;
    select p.full_name into friend from public.sitio_preview_draws d
      join public.sitio_preview_participants p on d.receiver_user_id=p.user_id where d.giver_user_id=actor;
    return jsonb_build_object('drawn',friend is not null,'friend_name',friend);
  end if;
  if not manager then raise insufficient_privilege; end if;
  if action='confirm' then
    lock table public.sitio_preview_draws in share mode;
    update public.sitio_preview_participants set payment_status='paid',paid_at=now(),updated_at=now()
      where user_id=participant_id and payment_status in ('pending','failed')
      returning paid_at into stamp;
    if not found then raise exception 'unavailable'; end if;
    insert into public.sitio_preview_receipts(participant,confirmed_by,confirmed_at)
      values(participant_id,actor,stamp);
    return jsonb_build_object('paid_at',stamp);
  elsif action='draw' then
    return jsonb_build_object('participants_drawn',public.sitio_preview_run_draw());
  elsif action='dashboard' then
    select jsonb_build_object('participants',coalesce(jsonb_agg(jsonb_build_object(
      'user_id',p.user_id,'full_name',p.full_name,'phone',p.phone,'email',u.email,
      'payment_status',p.payment_status,'paid_at',p.paid_at,'manual',r.participant is not null)
      order by p.payment_status='paid',p.created_at),'[]'::jsonb),
      'draw_done',exists(select from public.sitio_preview_draws),
      'totals',jsonb_build_object('total',count(*),'paid',count(*) filter(where payment_status='paid'),
      'confirmed_cents',coalesce(sum(p.amount_cents) filter(where payment_status='paid'),0)))
      into result from public.sitio_preview_participants p
      join auth.users u on p.user_id=u.id
      left join public.sitio_preview_receipts r on p.user_id=r.participant;
    return result;
  end if;
  raise insufficient_privilege;
end $$;
revoke all on function public.sitio_preview_portal(text,uuid) from public,anon,authenticated;
grant execute on function public.sitio_preview_portal(text,uuid) to authenticated;
