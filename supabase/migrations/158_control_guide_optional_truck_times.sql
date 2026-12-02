-- Control operation guides (Mixto Listo / servicios varios) may omit truck arrival and departure.
-- Dispatch guides still require both. Times stay paired: both empty or both filled.
-- The exemption is a transaction-local flag set only by the reviewed RPCs below, so legacy
-- RPCs and direct writes keep requiring times. No existing row is changed.
begin;

create function app_private.guide_times_optional(p_details jsonb) returns boolean
language sql immutable set search_path=pg_catalog as $$
 select coalesce(p_details->>'documentType','') in ('MIXTO_OPERATION','PANEXUS_OPERATION');
$$;
revoke all on function app_private.guide_times_optional(jsonb) from public,anon,authenticated,service_role;

create function pg_temp.patch(signature text, needle text, replacement text) returns void
language plpgsql as $$
declare definition text:=pg_get_functiondef(signature::regprocedure);
begin
 if (length(definition)-length(replace(definition,needle,'')))/length(needle)<>1 then
   raise exception 'CONTROL_GUIDE_TIMES_PREREQUISITE_CHANGED: %',signature;
 end if;
 execute replace(definition,needle,replacement);
end;
$$;

-- Both empty is accepted only while a control-guide RPC has set the flag.
select pg_temp.patch('app_private.dispatch_guide_truck_timestamps(uuid,date,time,time)',
 '  if p_arrival is null or p_departure is null then raise exception ''GUIDE_TRUCK_TIMES_REQUIRED''; end if;',
 '  if p_arrival is null and p_departure is null
     and current_setting(''app.guide_times_optional'',true)=''on'' then
    if not exists(select 1 from public.dispatches where id=p_dispatch_id) then raise exception ''DISPATCH_NOT_FOUND''; end if;
    return query select null::timestamptz, null::timestamptz;
    return;
  end if;
  if p_arrival is null or p_departure is null then raise exception ''GUIDE_TRUCK_TIMES_REQUIRED''; end if;');

select pg_temp.patch('app_private.guard_dispatch_guide_truck_times()',
 '  if new.truck_arrival_at is null or new.truck_departure_at is null then raise exception ''GUIDE_TRUCK_TIMES_REQUIRED''; end if;',
 '  if new.truck_arrival_at is null and new.truck_departure_at is null
     and current_setting(''app.guide_times_optional'',true)=''on'' then
    return new;
  end if;
  if new.truck_arrival_at is null or new.truck_departure_at is null then raise exception ''GUIDE_TRUCK_TIMES_REQUIRED''; end if;');

select pg_temp.patch('public.create_dispatch_guide_with_details(uuid,integer,text,date,jsonb,time,time,text,boolean,jsonb)',
 ' result:=public.create_dispatch_guide_with_review(',
 ' perform set_config(''app.guide_times_optional'',case when app_private.guide_times_optional(p_details) then ''on'' else ''off'' end,true);
 result:=public.create_dispatch_guide_with_review(');
select pg_temp.patch('public.create_dispatch_guide_with_details(uuid,integer,text,date,jsonb,time,time,text,boolean,jsonb)',
 ' return result;',
 ' perform set_config(''app.guide_times_optional'',''off'',true);
 return result;');

select pg_temp.patch('public.update_dispatch_guide_with_details(uuid,integer,text,date,jsonb,time,time,text,boolean,jsonb)',
 ' result:=public.update_dispatch_guide_with_review(',
 ' perform set_config(''app.guide_times_optional'',case when app_private.guide_times_optional(p_details) then ''on'' else ''off'' end,true);
 result:=public.update_dispatch_guide_with_review(');
select pg_temp.patch('public.update_dispatch_guide_with_details(uuid,integer,text,date,jsonb,time,time,text,boolean,jsonb)',
 ' return result;',
 ' perform set_config(''app.guide_times_optional'',''off'',true);
 return result;');

-- OCR commit: the reviewed payload carries the document type in its details.
select pg_temp.patch('public.commit_vision_ocr_guide(uuid,integer,text)',
 '  select arrival_at,departure_at into arrival,departure from app_private.dispatch_guide_truck_timestamps(',
 '  perform set_config(''app.guide_times_optional'',case when app_private.guide_times_optional(payload->''details'') then ''on'' else ''off'' end,true);
  select arrival_at,departure_at into arrival,departure from app_private.dispatch_guide_truck_timestamps(');
select pg_temp.patch('public.commit_vision_ocr_guide(uuid,integer,text)',
 '(payload->>''arrival'')::time,(payload->>''departure'')::time);',
 'nullif(payload->>''arrival'','''')::time,nullif(payload->>''departure'','''')::time);');

notify pgrst,'reload schema';
commit;
