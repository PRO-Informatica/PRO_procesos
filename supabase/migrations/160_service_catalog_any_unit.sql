-- Service catalogs may bring their own unit of measure (e.g. HORA), not only the usual list.
-- The usual units and their aliases (U, UNIDAD, UNITARIO -> UN; VIÁTICO -> VIATICO) keep their codes;
-- any other unit is stored as typed, in capitals (1-40 characters, one line), and registered in
-- units_of_measure. Products keep their operational units (KM, M3, UN). No existing row is changed.
-- Safe with or without 153 (CSAL units) and safe to re-run.
begin;

create or replace function app_private.normalize_service_catalog_unit(p_value text)
returns text language sql immutable parallel safe set search_path to 'pg_catalog' as $$
  select case
    when normalized_unit in ('UNIDAD', 'U', 'UNITARIO') then 'UN'
    when normalized_unit = 'VIÁTICO' then 'VIATICO'
    -- Supplier spreadsheets use a dash for an empty cell.
    when normalized_unit in ('-', '–', '—') then null
    when char_length(normalized_unit) between 1 and 40 and normalized_unit !~ '[[:cntrl:]]' then normalized_unit
    else null
  end
  from (
    select upper(regexp_replace(
      regexp_replace(normalize(coalesce(p_value, ''), NFKC),
        '^[[:space:]]+|[[:space:]]+$', '', 'g'),
      '[[:space:]]*/[[:space:]]*', '/', 'g'
    )) as normalized_unit
  ) normalized;
$$;

alter table public.project_service_prices drop constraint project_service_prices_unit_code_valid;
alter table public.project_service_prices add constraint project_service_prices_unit_code_valid check (
  unit_code is null or (unit_code = btrim(unit_code) and char_length(unit_code) between 1 and 40 and unit_code !~ '[[:cntrl:]]')
);

-- A new catalog unit becomes a known, active unit so guide lines can reference it.
create or replace function app_private.register_service_catalog_unit() returns trigger
language plpgsql security definer set search_path to 'pg_catalog', 'public' as $$
begin
  if new.unit_code is not null then
    insert into public.units_of_measure(code, name, active) values (new.unit_code, new.unit_code, true)
    on conflict (code) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function app_private.register_service_catalog_unit() from public, anon, authenticated, service_role;
drop trigger if exists project_service_prices_register_unit on public.project_service_prices;
create trigger project_service_prices_register_unit
  before insert or update of unit_code on public.project_service_prices
  for each row execute function app_private.register_service_catalog_unit();

-- Guide lines: services accept any active unit (still equal to the service's unit); products unchanged.
do $$
declare
 definition text:=pg_get_functiondef('app_private.resolve_dispatch_guide_lines(uuid,text,jsonb,uuid)'::regprocedure);
 list_check constant text:='v_unit is null or v_unit not in \([^)]*\)';
 matches integer:=regexp_count(definition,list_check);
begin
 if matches=1 then
   execute regexp_replace(definition,list_check,'v_unit is null');
 elsif matches<>0 or position('if nullif(btrim(coalesce(v_item->>''unit_code'','''')),'''') is not null and (
       v_unit is null
' in definition)=0 then
   raise exception 'SERVICE_ANY_UNIT_PREREQUISITE_CHANGED';
 end if;
end;
$$;

notify pgrst,'reload schema';
commit;
