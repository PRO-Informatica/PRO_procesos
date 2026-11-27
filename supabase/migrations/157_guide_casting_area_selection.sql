-- Área a fundir: residents pick one area and, when it has sub-elements, one or more of them.
-- Stored in dispatch_guides.casting_element as AREA or AREA:ELEMENT,ELEMENT.
-- Single-element values (PILES, COLUMNS, PILES_AND_COLUMNS and the 156 additions SLAB, STAIRS,
-- CAPITALS, CISTERN, SUBFLOOR, BASE_FILL) stay valid; no historical row is changed.
-- Safe on top of 156_more_casting_elements and on databases that only ran 139: each resident
-- check is rewritten whether it still lists values or already uses a pattern.
begin;
do $$
declare
 legacy constant text:='PILES|COLUMNS|PILES_AND_COLUMNS|SLAB|STAIRS|CAPITALS|CISTERN|SUBFLOOR|BASE_FILL';
 foundation constant text:='PILES|CAPITALS|CONNECTOR_BEAM|FOOTING|STRIP_FOOTING|MOISTURE_SILL';
 primary_items constant text:='COLUMNS|BEAMS_SLAB|SLAB|STAIRS|CAPITALS|CISTERN|SUBFLOOR|BASE_FILL|OTHER_ELEMENT';
 pattern text;
 programming_list constant text:='(''PILES'',''COLUMNS'',''PILES_AND_COLUMNS'',''SLAB'',''STAIRS'',''CAPITALS'',''CISTERN'',''SUBFLOOR'',''BASE_FILL'')';
 old_programming_list constant text:='(''PILES'',''COLUMNS'',''PILES_AND_COLUMNS'')';
 definition text;
 signature text;
 resident_regex constant text:='p_element (not in \([^)]*\)|!~ ''[^'']*'')';
 ocr_regex constant text:='coalesce\(payload->>''casting_element'',''''\) (not in \([^)]*\)|!~ ''[^'']*'')';
begin
 pattern:=format('^(%s|SECONDARY_STRUCTURE|FOUNDATION:(%s)(,(%s)){0,5}|PRIMARY_STRUCTURE:(%s)(,(%s)){0,8})$',
   legacy,foundation,foundation,primary_items,primary_items);

 -- Guides: accept area selections plus every single-element value.
 alter table public.dispatch_guides drop constraint dispatch_guides_casting_element_check;
 execute format('alter table public.dispatch_guides add constraint dispatch_guides_casting_element_check check(casting_element ~ %L)',pattern);

 definition:=pg_get_functiondef('app_private.save_guide_resident(uuid,text,boolean)'::regprocedure);
 if regexp_count(definition,resident_regex)<>1 then raise exception 'GUIDE_CASTING_AREA_PREREQUISITE_CHANGED: save_guide_resident'; end if;
 execute regexp_replace(definition,resident_regex,replace(format('p_element !~ %L',pattern),'\','\\'));

 definition:=pg_get_functiondef('public.commit_vision_ocr_guide(uuid,integer,text)'::regprocedure);
 if regexp_count(definition,ocr_regex)<>1 then raise exception 'GUIDE_CASTING_AREA_PREREQUISITE_CHANGED: commit_vision_ocr_guide'; end if;
 execute regexp_replace(definition,ocr_regex,replace(format('coalesce(payload->>''casting_element'','''') !~ %L',pattern),'\','\\'));

 -- Programming keeps single elements (workbook default); align databases that missed 156.
 alter table public.programming drop constraint programming_casting_element_check;
 execute 'alter table public.programming add constraint programming_casting_element_check check(casting_element in '||programming_list||')';
 alter table public.programming_revisions drop constraint programming_revisions_casting_element_check;
 execute 'alter table public.programming_revisions add constraint programming_revisions_casting_element_check check(casting_element in '||programming_list||')';
 foreach signature in array array['app_private.normalize_casting_element(text)','public.create_programming_batch(uuid,jsonb)'] loop
   definition:=pg_get_functiondef(signature::regprocedure);
   if position(old_programming_list in definition)>0 then
     execute replace(definition,old_programming_list,programming_list);
   elsif position(programming_list in definition)=0 then
     raise exception 'GUIDE_CASTING_AREA_PREREQUISITE_CHANGED: %',signature;
   end if;
 end loop;
end;
$$;
comment on column public.dispatch_guides.casting_element is
 'Área a fundir: FOUNDATION|PRIMARY_STRUCTURE[:ELEMENT,...] or SECONDARY_STRUCTURE; single legacy elements (PILES, COLUMNS, PILES_AND_COLUMNS, SLAB, STAIRS, CAPITALS, CISTERN, SUBFLOOR, BASE_FILL); NULL on old guides.';
notify pgrst,'reload schema';
commit;
