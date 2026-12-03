-- Platform admins can edit or delete one service of a project's price catalog.
-- Editing changes only the catalog: guide lines keep their own code, description and unit price.
-- Deleting unlinks guide lines (dispatch_guide_lines.service_price_id ON DELETE SET NULL); they keep
-- their stored data. Both use optimistic concurrency on updated_at and write an audit event.
-- Works with or without 153 (code is optional only where 153 made it nullable).
begin;

create function public.platform_update_project_service_price(
  p_company_id uuid, p_project_id uuid, p_service_id uuid, p_code text, p_description text,
  p_observations text, p_unit_code text, p_price numeric, p_expected_updated_at timestamptz
) returns void language plpgsql security definer set search_path to 'pg_catalog', 'public', 'app_private' as $$
declare
  v_before public.project_service_prices%rowtype;
  v_after public.project_service_prices%rowtype;
  v_code text := nullif(btrim(coalesce(p_code, '')), '');
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_observations text := nullif(btrim(coalesce(p_observations, '')), '');
  v_unit text := app_private.normalize_service_catalog_unit(p_unit_code);
begin
  if auth.uid() is null or not app_private.is_platform_admin() then raise exception 'PERMISSION_DENIED'; end if;
  perform 1 from public.projects where id = p_project_id and company_id = p_company_id for update;
  if not found then raise exception 'PROJECT_NOT_FOUND'; end if;
  if v_unit is null and btrim(coalesce(p_unit_code, '')) !~ '^(-|–|—)?$' then raise exception 'SERVICE_UNIT_INVALID'; end if;
  if p_price is null or p_price < 0 or p_price <> round(p_price, 4) then raise exception 'SERVICE_PRICE_INVALID'; end if;
  if v_code is null and v_description is null then raise exception 'SERVICE_DESCRIPTION_REQUIRED'; end if;
  select * into v_before from public.project_service_prices where id = p_service_id and project_id = p_project_id for update;
  if not found then raise exception 'SERVICE_NOT_FOUND'; end if;
  if p_expected_updated_at is distinct from v_before.updated_at then raise exception 'CATALOG_CONFLICT'; end if;
  begin
    update public.project_service_prices
      set code = v_code, description = v_description, observations = v_observations, unit_code = v_unit, price = p_price
      where id = p_service_id returning * into v_after;
  exception
    when unique_violation then raise exception 'SERVICE_DUPLICATE';
    when not_null_violation then raise exception 'SERVICE_CODE_REQUIRED';
    when check_violation then raise exception 'SERVICE_INVALID';
  end;
  insert into public.audit_events(actor_user_id, company_id, project_id, entity_type, entity_id, action, old_values, new_values)
  values(auth.uid(), p_company_id, p_project_id, 'project_price_catalog', p_service_id, 'PROJECT_SERVICE_PRICE_UPDATED',
    jsonb_build_object('code', v_before.code, 'description', v_before.description, 'observations', v_before.observations,
      'unit_code', v_before.unit_code, 'price', v_before.price),
    jsonb_build_object('code', v_after.code, 'description', v_after.description, 'observations', v_after.observations,
      'unit_code', v_after.unit_code, 'price', v_after.price));
end;
$$;

create function public.platform_delete_project_service_price(
  p_company_id uuid, p_project_id uuid, p_service_id uuid, p_expected_updated_at timestamptz
) returns integer language plpgsql security definer set search_path to 'pg_catalog', 'public', 'app_private' as $$
declare
  v_before public.project_service_prices%rowtype;
  v_lines integer;
begin
  if auth.uid() is null or not app_private.is_platform_admin() then raise exception 'PERMISSION_DENIED'; end if;
  perform 1 from public.projects where id = p_project_id and company_id = p_company_id for update;
  if not found then raise exception 'PROJECT_NOT_FOUND'; end if;
  select * into v_before from public.project_service_prices where id = p_service_id and project_id = p_project_id for update;
  if not found then raise exception 'SERVICE_NOT_FOUND'; end if;
  if p_expected_updated_at is distinct from v_before.updated_at then raise exception 'CATALOG_CONFLICT'; end if;
  select count(*) into v_lines from public.dispatch_guide_lines where service_price_id = p_service_id;
  delete from public.project_service_prices where id = p_service_id;
  insert into public.audit_events(actor_user_id, company_id, project_id, entity_type, entity_id, action, old_values, new_values)
  values(auth.uid(), p_company_id, p_project_id, 'project_price_catalog', p_service_id, 'PROJECT_SERVICE_PRICE_DELETED',
    jsonb_build_object('code', v_before.code, 'description', v_before.description, 'observations', v_before.observations,
      'unit_code', v_before.unit_code, 'price', v_before.price),
    jsonb_build_object('guide_lines_unlinked', v_lines));
  return v_lines;
end;
$$;

revoke all on function public.platform_update_project_service_price(uuid, uuid, uuid, text, text, text, text, numeric, timestamptz) from public, anon;
revoke all on function public.platform_delete_project_service_price(uuid, uuid, uuid, timestamptz) from public, anon;
grant execute on function public.platform_update_project_service_price(uuid, uuid, uuid, text, text, text, text, numeric, timestamptz) to authenticated, service_role;
grant execute on function public.platform_delete_project_service_price(uuid, uuid, uuid, timestamptz) to authenticated, service_role;

notify pgrst, 'reload schema';
commit;
