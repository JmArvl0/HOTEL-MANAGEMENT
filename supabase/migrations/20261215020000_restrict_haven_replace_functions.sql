-- The legacy maintenance procedure exists in hosted databases and the schema
-- snapshot. Fresh migration replays do not need it and must not create it.
do $permissions$
begin
  if to_regprocedure('public.haven_replace_functions(text[],text,text,integer)') is not null then
    revoke all on procedure public.haven_replace_functions(text[], text, text, integer)
      from public, anon, authenticated;
    grant execute on procedure public.haven_replace_functions(text[], text, text, integer)
      to service_role;
  end if;
end
$permissions$;
