-- DEV only. Service catalogs accept their own units (e.g. HORA) and guide lines can use them. Everything rolls back.
begin;
do $$
declare
 candidate record; project uuid; supplier uuid; actor uuid; program uuid; dispatch uuid; product uuid; ref text;
 day date:=date '2026-11-04'; created jsonb; lines jsonb; guide uuid; version integer; capture uuid; payload jsonb; response jsonb; service uuid;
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
   'order_number','QA-UM-'||gen_random_uuid(),'lines',jsonb_build_array(jsonb_build_object('quantity',7,'unit_code','M3','concrete_type',ref)),'delivery_modes',jsonb_build_array('DIRECT'))));
 program:=(created->'programming_ids'->>0)::uuid;
 dispatch:=public.start_dispatch(program,'2026-11-04T13:05:00Z','QA tiempos');
 version:=1;
 lines:=jsonb_build_array(jsonb_build_object('catalog_type','PRODUCT','catalog_item_id',product,'quantity',2,'unit_code','M3'));

 execute 'reset role';
 -- A catalog unit outside the usual list is stored and registered as an active unit.
 insert into public.project_service_prices(project_id,code,description,unit_code,price)
   values(project,'QA-HORA-'||gen_random_uuid(),'Servicio por hora',app_private.normalize_service_catalog_unit(' hora '),25)
   returning id into service;
 if (select unit_code from public.project_service_prices where id=service)<>'HORA' then raise exception 'QA_SERVICE_UNIT_NOT_NORMALIZED'; end if;
 if not exists(select 1 from public.units_of_measure where code='HORA' and active) then raise exception 'QA_SERVICE_UNIT_NOT_REGISTERED'; end if;
 begin
   insert into public.project_service_prices(project_id,code,description,unit_code,price) values(project,'QA-MALA','Servicio',repeat('X',41),1);
   raise exception 'QA_SERVICE_UNIT_LENGTH_BYPASS';
 exception when check_violation then null; end;
 execute 'set local role authenticated';
 -- A guide line uses the service's own unit; products still reject it.
 created:=public.create_dispatch_guide_with_details(dispatch,version,'QA-SERVICIO-HORA',day,
   jsonb_build_array(jsonb_build_object('catalog_type','SERVICE','catalog_item_id',service,'quantity',3,'unit_code','HORA')),
   time '08:00',time '10:00','FOUNDATION:FOOTING',false,jsonb_build_object('documentType','DISPATCH_GUIDE'));
 version:=(created->>'dispatch_version')::integer;
 if not exists(select 1 from public.dispatch_guide_lines where guide_id=(created->>'guide_id')::uuid and unit_code='HORA' and service_price_id=service) then raise exception 'QA_SERVICE_UNIT_LINE'; end if;
 begin
   perform public.create_dispatch_guide_with_details(dispatch,version,'QA-PRODUCTO-HORA',day,
     jsonb_build_array(jsonb_build_object('catalog_type','PRODUCT','catalog_item_id',product,'quantity',1,'unit_code','HORA')),
     time '08:00',time '10:00','FOUNDATION:FOOTING',false,jsonb_build_object('documentType','DISPATCH_GUIDE'));
   raise exception 'QA_PRODUCT_CUSTOM_UNIT_BYPASS';
 exception when raise_exception then if sqlerrm<>'INVALID_OR_INACTIVE_UNIT_OF_MEASURE' then raise; end if; end;
 execute 'reset role';
 raise notice 'QA_SERVICE_CATALOG_ANY_UNIT_OK';
end;
$$;
rollback;
