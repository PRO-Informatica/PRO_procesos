-- DEV only. Control operation guides may omit truck times; dispatch guides may not. Everything rolls back.
begin;
do $$
declare
 candidate record; project uuid; supplier uuid; actor uuid; program uuid; dispatch uuid; product uuid; ref text;
 day date:=date '2026-11-04'; created jsonb; lines jsonb; guide uuid; version integer; capture uuid; payload jsonb; response jsonb;
 control jsonb:=jsonb_build_object('documentType','MIXTO_OPERATION');
 services jsonb:=jsonb_build_object('documentType','PANEXUS_OPERATION');
 dispatch_doc jsonb:=jsonb_build_object('documentType','DISPATCH_GUIDE');
begin
 for candidate in select p.id,r.supplier_id,a.id actor from public.projects p
   join public.project_suppliers r on r.project_id=p.id and r.active
   join public.suppliers s on s.id=r.supplier_id and s.active
   cross join public.profiles a where p.status='ACTIVE' and a.active
   and exists(select 1 from public.project_product_prices v where v.project_id=p.id) order by p.id,a.id loop
   perform set_config('request.jwt.claim.sub',candidate.actor::text,true);
   if app_private.has_project_permission(candidate.id,'programming.create') and app_private.has_project_permission(candidate.id,'programming.confirm')
     and app_private.has_project_permission(candidate.id,'dispatch.create') and app_private.has_project_permission(candidate.id,'dispatch.modify')
     and app_private.has_project_permission(candidate.id,'dispatch.manage_guides') then
     project:=candidate.id;supplier:=candidate.supplier_id;actor:=candidate.actor;exit;
   end if;
 end loop;
 if actor is null then raise exception 'QA_ACTOR_REQUIRED'; end if;
 select p.id,p.reference into product,ref from public.project_product_prices p where p.project_id=project order by p.id limit 1;
 execute 'set local role authenticated';
 created:=public.create_programming_batch(project,jsonb_build_array(jsonb_build_object('supplier_id',supplier,'scheduled_at','2026-11-04T13:00:00Z',
   'order_number','QA-TIMES-'||gen_random_uuid(),'lines',jsonb_build_array(jsonb_build_object('quantity',7,'unit_code','M3','concrete_type',ref)),'delivery_modes',jsonb_build_array('DIRECT'))));
 program:=(created->'programming_ids'->>0)::uuid;
 dispatch:=public.start_dispatch(program,'2026-11-04T13:05:00Z','QA tiempos');
 version:=1;
 lines:=jsonb_build_array(jsonb_build_object('catalog_type','PRODUCT','catalog_item_id',product,'quantity',2,'unit_code','M3'));

 -- Control guide without times is saved with both times empty.
 created:=public.create_dispatch_guide_with_details(dispatch,version,'QA-CONTROL-SIN-HORAS',day,lines,null,null,'FOUNDATION:FOOTING',false,control);
 version:=(created->>'dispatch_version')::integer; guide:=(created->>'guide_id')::uuid;
 if not exists(select 1 from public.dispatch_guides where id=guide and truck_arrival_at is null and truck_departure_at is null) then raise exception 'QA_CONTROL_TIMES_NOT_EMPTY'; end if;
 -- Editing it keeps times optional, and times can still be added later.
 version:=public.update_dispatch_guide_with_details(guide,version,'QA-CONTROL-SIN-HORAS',day,
   jsonb_build_array(jsonb_build_object('line_id',(select id from public.dispatch_guide_lines where guide_id=guide),'catalog_type','PRODUCT','catalog_item_id',product,'quantity',3,'unit_code','M3')),
   null,null,'FOUNDATION:FOOTING',false,services);
 version:=public.update_dispatch_guide_with_details(guide,version,'QA-CONTROL-SIN-HORAS',day,
   jsonb_build_array(jsonb_build_object('line_id',(select id from public.dispatch_guide_lines where guide_id=guide),'catalog_type','PRODUCT','catalog_item_id',product,'quantity',3,'unit_code','M3')),
   time '08:00',time '09:00','FOUNDATION:FOOTING',false,services);
 if not exists(select 1 from public.dispatch_guides where id=guide and truck_arrival_at is not null and truck_departure_at is not null) then raise exception 'QA_CONTROL_TIMES_NOT_SAVED'; end if;

 -- Dispatch guides still require both times.
 begin
   perform public.create_dispatch_guide_with_details(dispatch,version,'QA-DESPACHO-SIN-HORAS',day,lines,null,null,'FOUNDATION:FOOTING',false,dispatch_doc);
   raise exception 'QA_DISPATCH_GUIDE_TIMES_BYPASS';
 exception when raise_exception then if sqlerrm<>'GUIDE_TRUCK_TIMES_REQUIRED' then raise; end if; end;
 -- A single time is never accepted, even on control guides.
 begin
   perform public.create_dispatch_guide_with_details(dispatch,version,'QA-CONTROL-UNA-HORA',day,lines,time '08:00',null,'FOUNDATION:FOOTING',false,control);
   raise exception 'QA_SINGLE_TIME_BYPASS';
 exception when raise_exception then if sqlerrm<>'GUIDE_TRUCK_TIMES_REQUIRED' then raise; end if; end;
 -- Legacy RPCs without details keep requiring times, and the flag does not leak after a control save.
 created:=public.create_dispatch_guide_with_details(dispatch,version,'QA-CONTROL-2',day,lines,null,null,'FOUNDATION:FOOTING',false,control);
 version:=(created->>'dispatch_version')::integer;
 begin
   perform public.create_dispatch_guide_with_review(dispatch,version,'QA-LEGACY-SIN-HORAS',day,lines,null,null,'FOUNDATION:FOOTING',false);
   raise exception 'QA_LEGACY_TIMES_BYPASS';
 exception when raise_exception then if sqlerrm<>'GUIDE_TRUCK_TIMES_REQUIRED' then raise; end if; end;
 execute 'reset role';

 -- OCR commit of a control guide with empty times.
 payload:=jsonb_build_object('casting_element','PRIMARY_STRUCTURE:SLAB','laboratory_applied',false,'guide_number','QA-OCR-CONTROL','guide_date',day,'arrival','','departure','',
   'identity_checks','[]'::jsonb,'parser_version','mixto-v2','details',control,
   'lines',jsonb_build_array(jsonb_build_object('catalog_type','PRODUCT','catalog_item_id',product,'quantity',1,'unit_code','M3')));
 insert into public.guide_ocr_captures(project_id,dispatch_id,created_by,status,original_path,original_name,original_mime,original_size,original_sha256,
   extraction,review_payload,review_hash) values(project,dispatch,actor,'EXTRACTED','qa/'||gen_random_uuid(),'qa.jpg','image/jpeg',100,repeat('a',64),'{}',payload,'approved') returning id into capture;
 execute 'set local role authenticated';
 response:=public.commit_vision_ocr_guide(capture,version,'approved');
 execute 'reset role';
 if not exists(select 1 from public.dispatch_guides where id=(response->>'guide_id')::uuid and truck_arrival_at is null) then raise exception 'QA_OCR_CONTROL_TIMES'; end if;
 raise notice 'QA_CONTROL_GUIDE_OPTIONAL_TIMES_OK';
end;
$$;
rollback;
