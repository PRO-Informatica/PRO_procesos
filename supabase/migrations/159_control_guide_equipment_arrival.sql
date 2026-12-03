-- Control operation guides record the equipment arrival time ("Hora de llegada de equipo")
-- in the guide details JSON. Optional, HH:MM. No existing row is changed.
-- Start and end of the operation keep using truck_arrival_at / truck_departure_at (labels only change).
begin;
do $$
declare
 definition text:=pg_get_functiondef('app_private.save_guide_details(uuid,jsonb)'::regprocedure);
 keys_needle constant text:='''operator'',''observations'',''castingElementObservations'')';
 time_needle constant text:=' if coalesce(p_details->>''documentType'',''DISPATCH_GUIDE'') not in';
begin
 if (length(definition)-length(replace(definition,keys_needle,'')))/length(keys_needle)<>1
   or (length(definition)-length(replace(definition,time_needle,'')))/length(time_needle)<>1 then
   raise exception 'GUIDE_EQUIPMENT_ARRIVAL_PREREQUISITE_CHANGED';
 end if;
 definition:=replace(definition,keys_needle,'''operator'',''observations'',''castingElementObservations'',''equipmentArrivalTime'')');
 definition:=replace(definition,time_needle,
 ' if coalesce(p_details->>''equipmentArrivalTime'','''')<>'''' and p_details->>''equipmentArrivalTime'' !~ ''^([01][0-9]|2[0-3]):[0-5][0-9]$'' then
   raise exception ''GUIDE_DETAILS_INVALID'';
 end if;
'||time_needle);
 -- Keep the existing permission, audit and atomic save checks intact.
 execute definition;
end;
$$;
notify pgrst,'reload schema';
commit;
