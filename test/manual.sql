begin;
do $$
declare t text; f text; a uuid:=gen_random_uuid(); u uuid; v jsonb; blocked boolean;
begin
  create temp table users(id uuid, email text,raw_user_meta_data jsonb,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz);
  create temp table admins(user_id uuid);
  insert into users values(a,'admin@example.org','{}',now(),null,null);
  insert into admins values(a);
  foreach t in array array['participants','receipts','draws'] loop
    execute format('create temporary table sitio_%I (like public.sitio_preview_%I including all)',t,t);
  end loop;
  for f in select pg_get_functiondef(oid) from pg_proc where proname in
    ('sitio_preview_portal','sitio_preview_run_draw') and pronamespace='public'::regnamespace
  loop
    execute replace(replace(replace(f,'public.sitio_preview_','pg_temp.sitio_'),'auth.users','pg_temp.users'),'public.sitio_admins','pg_temp.admins');
  end loop;
  for i in 1..15 loop
    u:=gen_random_uuid();
    insert into users values(u,'test@example.org',jsonb_build_object('full_name','Pessoa '||i),now(),null,null);
    perform set_config('request.jwt.claim.sub',u::text,true);
    v:=pg_temp.sitio_portal('status');
    if v#>>'{participant,payment_status}'<>'pending' then raise exception 'initial'; end if;
    foreach t in array array['confirm','draw','dashboard','friend'] loop
      blocked:=false;
      begin perform pg_temp.sitio_portal(t,u); exception when insufficient_privilege then blocked:=true; end;
      if not blocked then raise exception 'unauthorized'; end if;
    end loop;
    perform set_config('request.jwt.claim.sub',a::text,true);
    perform pg_temp.sitio_portal('confirm',u);
    blocked:=false;
    begin perform pg_temp.sitio_portal('confirm',u); exception when raise_exception then blocked:=true; end;
    if not blocked then raise exception 'duplicate'; end if;
    if i=14 then
      blocked:=false;
      begin perform pg_temp.sitio_portal('draw'); exception when raise_exception then blocked:=true; end;
      if not blocked then raise exception 'threshold'; end if;
    end if;
  end loop;
  v:=pg_temp.sitio_portal('dashboard');
  if v#>>'{totals,confirmed_cents}'<>'120000' or (select count(*) from pg_temp.sitio_receipts where confirmed_by=a)<>15 then raise exception 'totals'; end if;
  if pg_temp.sitio_portal('draw')->>'participants_drawn'<>'15' then raise exception 'draw'; end if;
  perform set_config('request.jwt.claim.sub',u::text,true);
  v:=pg_temp.sitio_portal('friend');
  if v->>'friend_name' is null or v->>'friend_name'='Pessoa 15' then raise exception 'friend'; end if;
end $$;
select 'ok' as tested;
rollback;
