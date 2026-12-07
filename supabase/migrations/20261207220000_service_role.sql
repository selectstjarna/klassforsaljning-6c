-- Mejlfunktionen (edge-funktionen meddela) läser beställningen med service_role-nyckeln.
-- I produktionsprojektet hade service_role inga rättigheter på tabellerna, så funktionen svarade
-- "Hittar inte beställningen". Ge service_role samma rättigheter som i ett nytt Supabase-projekt.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant usage on schema public to service_role;
    grant select, insert, update, delete on all tables in schema public to service_role;
    grant usage, select on all sequences in schema public to service_role;
    alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
    alter default privileges in schema public grant usage, select on sequences to service_role;
  end if;
end $$;
