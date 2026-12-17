-- Test the installed functions with isolated temporary copies and no Auth records.
begin;
do $$
declare t text; f text; u uuid; refused boolean:=false;
begin
  foreach t in array array['participants','payments','draws','webhook_events'] loop
    execute format('create temporary table sitio_%I (like public.sitio_preview_%I including all)',t,t);
  end loop;
  for f in select pg_get_functiondef(oid) from pg_proc where proname in
    ('sitio_preview_run_draw','sitio_preview_attach_order','sitio_preview_apply_order') and pronamespace='public'::regnamespace
  loop
    execute replace(f,'public.sitio_preview_','pg_temp.sitio_');
  end loop;
  for i in 1..15 loop
    u:=gen_random_uuid();
    insert into pg_temp.sitio_participants(user_id,full_name) values(u,'Teste '||i);
    perform pg_temp.sitio_attach_order(u,i::text,'test');
    perform pg_temp.sitio_apply_order(u,i::text,'event'||i,'paid','test');
    if pg_temp.sitio_apply_order(u,i::text,'event'||i,'paid','test') then raise exception 'duplicate'; end if;
    if i=14 then
      begin perform pg_temp.sitio_run_draw();
      exception when raise_exception then refused:=position('15' in sqlerrm)>0; end;
      if not refused then raise exception 'threshold'; end if;
    end if;
  end loop;
  if pg_temp.sitio_run_draw()<>15 then raise exception 'count'; end if;
  if (select count(distinct receiver_user_id) from pg_temp.sitio_draws where giver_user_id<>receiver_user_id)<>15 then raise exception 'pairs'; end if;
  refused:=false;
  begin perform pg_temp.sitio_run_draw(); exception when raise_exception then refused:=true; end;
  if not refused then raise exception 'repeat'; end if;
  perform pg_temp.sitio_apply_order(u,'15','refund','refunded','test');
  perform pg_temp.sitio_apply_order(u,'15','late','paid','test');
  if (select payment_status from pg_temp.sitio_participants where user_id=u)<>'refunded' then raise exception 'refund'; end if;
end $$;
select 'ok' as result;
rollback;
