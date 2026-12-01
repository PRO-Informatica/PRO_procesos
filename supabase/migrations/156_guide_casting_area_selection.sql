-- Área a fundir: residents pick one area and, when it has sub-elements, one or more of them.
-- Stored in dispatch_guides.casting_element as AREA or AREA:ELEMENT,ELEMENT.
-- Legacy values (PILES, COLUMNS, PILES_AND_COLUMNS) stay valid; no historical row is changed.
begin;
do $$
declare
 pattern constant text:='^(PILES|COLUMNS|PILES_AND_COLUMNS|SECONDARY_STRUCTURE'
   '|FOUNDATION:(PILES|CAPITALS|CONNECTOR_BEAM|FOOTING|STRIP_FOOTING|MOISTURE_SILL)(,(PILES|CAPITALS|CONNECTOR_BEAM|FOOTING|STRIP_FOOTING|MOISTURE_SILL)){0,5}'
   '|PRIMARY_STRUCTURE:(COLUMNS|BEAMS_SLAB|OTHER_ELEMENT)(,(COLUMNS|BEAMS_SLAB|OTHER_ELEMENT)){0,2})$';
 resident_def text:=pg_get_functiondef('app_private.save_guide_resident(uuid,text,boolean)'::regprocedure);
 resident_needle constant text:='p_element not in (''COLUMNS'',''PILES'',''PILES_AND_COLUMNS'')';
 ocr_def text:=pg_get_functiondef('public.commit_vision_ocr_guide(uuid,integer,text)'::regprocedure);
 ocr_needle constant text:='coalesce(payload->>''casting_element'','''') not in (''COLUMNS'',''PILES'',''PILES_AND_COLUMNS'')';
begin
 if (length(resident_def)-length(replace(resident_def,resident_needle,'')))/length(resident_needle)<>1
   or (length(ocr_def)-length(replace(ocr_def,ocr_needle,'')))/length(ocr_needle)<>1 then
   raise exception 'GUIDE_CASTING_AREA_PREREQUISITE_CHANGED';
 end if;

 alter table public.dispatch_guides drop constraint dispatch_guides_casting_element_check;
 execute format('alter table public.dispatch_guides add constraint dispatch_guides_casting_element_check check(casting_element ~ %L)',pattern);

 -- Keep the existing permission, audit and atomic save checks intact.
 execute replace(resident_def,resident_needle,format('p_element !~ %L',pattern));
 execute replace(ocr_def,ocr_needle,format('coalesce(payload->>''casting_element'','''') !~ %L',pattern));
end;
$$;
comment on column public.dispatch_guides.casting_element is
 'Área a fundir: FOUNDATION|PRIMARY_STRUCTURE[:ELEMENT,...] or SECONDARY_STRUCTURE; legacy PILES, COLUMNS, PILES_AND_COLUMNS; NULL on old guides.';
notify pgrst,'reload schema';
commit;
