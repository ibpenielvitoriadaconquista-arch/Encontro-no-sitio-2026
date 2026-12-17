-- Serialize registration and notification changes per participant.
create or replace function public.sitio_attach_order(p_user uuid,p_order text,p_url text)
returns text language plpgsql set search_path='' as $$
declare person public.sitio_participants; active public.sitio_payments;
begin
  select * into strict person from public.sitio_participants where user_id=p_user for update;
  if person.payment_status='paid' then return null; end if;
  select * into active from public.sitio_payments where mp_order_id=person.mp_order_id;
  if active.status='created' then return active.checkout_url; end if;
  if active.status='pending' then return null; end if;
  insert into public.sitio_payments(user_id,mp_order_id,checkout_url) values(p_user,p_order,p_url);
  update public.sitio_participants set mp_order_id=p_order,payment_status='pending',updated_at=now()
    where user_id=p_user;
  return p_url;
end $$;

create or replace function public.sitio_apply_order(p_user uuid,p_order text,p_event text,p_state text,p_raw text)
returns boolean language plpgsql set search_path='' as $$
declare active public.sitio_payments; confirmed public.sitio_payments;
begin
  lock table public.sitio_draws in share mode;
  perform 1 from public.sitio_participants where user_id=p_user for update;
  select * into active from public.sitio_payments where user_id=p_user and mp_order_id=p_order for update;
  if not found then return false; end if;
  insert into public.sitio_webhook_events(notification_id,mp_order_id,event_type,signature_valid)
  values(p_event,p_order,p_raw,true) on conflict do nothing;
  if not found or active.status='refunded'
    or (active.status='paid' and p_state not in ('refunded','cancelled'))
    or (active.status in ('failed','cancelled') and p_state in ('pending','created'))
    or (active.status='pending' and p_state='created') then return false; end if;
  update public.sitio_payments set status=p_state,raw_status=p_raw,updated_at=now(),
    paid_at=case when p_state='paid' then coalesce(paid_at,now()) end where id=active.id;
  select * into confirmed from public.sitio_payments where user_id=p_user and status='paid'
    order by paid_at limit 1;
  if found then
    update public.sitio_participants set payment_status='paid',paid_at=confirmed.paid_at,
      mp_order_id=confirmed.mp_order_id,updated_at=now() where user_id=p_user;
  else
    update public.sitio_participants set paid_at=null,updated_at=now(),
      payment_status=case when p_state='refunded' then 'refunded'
        when p_state in ('failed','cancelled') then 'failed' else 'pending' end
      where user_id=p_user and mp_order_id=p_order;
  end if;
  return true;
end $$;
revoke all on function public.sitio_attach_order(uuid,text,text),public.sitio_apply_order(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.sitio_attach_order(uuid,text,text),public.sitio_apply_order(uuid,text,text,text,text) to service_role;
