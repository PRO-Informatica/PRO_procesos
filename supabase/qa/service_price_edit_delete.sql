-- DEV only. Platform admins edit and delete catalog services; guide lines keep their data. Everything rolls back.
begin;
do $$
declare
 candidate record; project uuid; supplier uuid; actor uuid; program uuid; dispatch uuid; product uuid; ref text;
 day date:=date '2026-11-04'; created jsonb; lines jsonb; guide uuid; version integer; capture uuid; payload jsonb; response jsonb; service uuid; admin uuid; company uuid; stamp timestamptz;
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
   'order_number','QA-SERV-'||gen_random_uuid(),'lines',jsonb_build_array(jsonb_build_object('quantity',7,'unit_code','M3','concrete_type',ref)),'delivery_modes',jsonb_build_array('DIRECT'))));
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
 select pa.user_id into admin from public.platform_admins pa join public.profiles p on p.id=pa.user_id where pa.active and p.active limit 1;
 if admin is null then raise exception 'QA_PLATFORM_ADMIN_REQUIRED'; end if;
 select company_id into company from public.projects where id=project;
 guide:=(created->>'guide_id')::uuid;
 select updated_at into stamp from public.project_service_prices where id=service;
 -- Non-admins cannot edit or delete catalog services.
 execute 'set local role authenticated';
 begin
   perform public.platform_delete_project_service_price(company,project,service,stamp);
   raise exception 'QA_NON_ADMIN_DELETE';
 exception when raise_exception then if sqlerrm<>'PERMISSION_DENIED' then raise; end if; end;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',admin::text,true);
 execute 'set local role authenticated';
 -- Edit: catalog changes, guide line keeps its stored price; a stale stamp is a conflict.
 perform public.platform_update_project_service_price(company,project,service,'QA-HORA-EDITADO','Servicio por hora editado',null,'viaje',30.5,stamp);
 begin
   -- One transaction shares now(): an older stamp stands in for another user's earlier read.
   perform public.platform_update_project_service_price(company,project,service,'QA-OTRO','Otro',null,'HORA',1,stamp - interval '1 second');
   raise exception 'QA_STALE_EDIT_ALLOWED';
 exception when raise_exception then if sqlerrm<>'CATALOG_CONFLICT' then raise; end if; end;
 execute 'reset role';
 if not exists(select 1 from public.project_service_prices where id=service and code='QA-HORA-EDITADO' and unit_code='VIAJE' and price=30.5) then raise exception 'QA_SERVICE_NOT_EDITED'; end if;
 if not exists(select 1 from public.units_of_measure where code='VIAJE') then raise exception 'QA_EDIT_UNIT_NOT_REGISTERED'; end if;
 if not exists(select 1 from public.dispatch_guide_lines where guide_id=guide and service_price_id=service and unit_price=25) then raise exception 'QA_GUIDE_PRICE_CHANGED'; end if;
 select updated_at into stamp from public.project_service_prices where id=service;
 execute 'set local role authenticated';
 begin
   perform public.platform_update_project_service_price(company,project,service,'QA-HORA-EDITADO','Servicio',null,repeat('X',41),1,stamp);
   raise exception 'QA_INVALID_UNIT_ALLOWED';
 exception when raise_exception then if sqlerrm<>'SERVICE_UNIT_INVALID' then raise; end if; end;
 -- Delete: the guide line keeps its data and is only unlinked.
 if public.platform_delete_project_service_price(company,project,service,stamp)<>1 then raise exception 'QA_DELETE_COUNT'; end if;
 execute 'reset role';
 if exists(select 1 from public.project_service_prices where id=service) then raise exception 'QA_SERVICE_NOT_DELETED'; end if;
 if not exists(select 1 from public.dispatch_guide_lines where guide_id=guide and service_price_id is null and unit_price=25 and unit_code='HORA') then raise exception 'QA_GUIDE_LINE_LOST'; end if;
 if (select count(*) from public.audit_events where entity_id=service and action in ('PROJECT_SERVICE_PRICE_UPDATED','PROJECT_SERVICE_PRICE_DELETED'))<>2 then raise exception 'QA_AUDIT_MISSING'; end if;
 raise notice 'QA_SERVICE_EDIT_DELETE_OK';
end;
$$;
rollback;
