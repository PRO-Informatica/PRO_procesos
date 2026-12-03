-- DEV only. Control operation guides store «Hora de llegada de equipo» (HH:MM). Everything rolls back.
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
   'order_number','QA-EQUIPO-'||gen_random_uuid(),'lines',jsonb_build_array(jsonb_build_object('quantity',7,'unit_code','M3','concrete_type',ref)),'delivery_modes',jsonb_build_array('DIRECT'))));
 program:=(created->'programming_ids'->>0)::uuid;
 dispatch:=public.start_dispatch(program,'2026-11-04T13:05:00Z','QA tiempos');
 version:=1;
 lines:=jsonb_build_array(jsonb_build_object('catalog_type','PRODUCT','catalog_item_id',product,'quantity',2,'unit_code','M3'));

 -- Equipment arrival time is stored in the guide details; invalid values roll back the save.
 created:=public.create_dispatch_guide_with_details(dispatch,version,'QA-EQUIPO',day,lines,time '08:00',time '10:30','FOUNDATION:FOOTING',false,
   control||jsonb_build_object('equipmentArrivalTime','07:45'));
 version:=(created->>'dispatch_version')::integer; guide:=(created->>'guide_id')::uuid;
 if (select details->>'equipmentArrivalTime' from public.dispatch_guides where id=guide) is distinct from '07:45' then raise exception 'QA_EQUIPMENT_ARRIVAL_NOT_SAVED'; end if;
 begin
   perform public.create_dispatch_guide_with_details(dispatch,version,'QA-EQUIPO-INVALIDO',day,lines,null,null,'FOUNDATION:FOOTING',false,
     control||jsonb_build_object('equipmentArrivalTime','7:45'));
   raise exception 'QA_EQUIPMENT_ARRIVAL_FORMAT_BYPASS';
 exception when raise_exception then if sqlerrm<>'GUIDE_DETAILS_INVALID' then raise; end if; end;
 if exists(select 1 from public.dispatch_guides where dispatch_id=dispatch and guide_number='QA-EQUIPO-INVALIDO') then raise exception 'QA_EQUIPMENT_INVALID_NOT_ATOMIC'; end if;
 execute 'reset role';
 raise notice 'QA_CONTROL_GUIDE_EQUIPMENT_ARRIVAL_OK';
end;
$$;
rollback;
