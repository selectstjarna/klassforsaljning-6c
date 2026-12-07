-- Köparen bokar själv en tid för hämtning i appen när varorna är klara: en kväll mellan 18 och 21,
-- i ett av fönstren 18–19, 19–20 eller 20–21. hamttid är fönstrets början.
alter table bestallning add column if not exists hamttid timestamptz;

create or replace function boka_hamtning(p_id uuid, p_tid timestamptz) returns bestallning
language plpgsql security definer set search_path = public as $$
declare
  v_b     bestallning;
  v_lokal timestamp := p_tid at time zone 'Europe/Stockholm';
begin
  select * into v_b from bestallning where id = p_id for update;
  if not found or v_b.user_id is distinct from auth.uid() then raise exception 'Beställningen finns inte.'; end if;
  if v_b.status = 'hamtad' then raise exception 'Varorna är redan hämtade.'; end if;
  if v_b.status <> 'klar' then raise exception 'Du kan boka en tid när varorna är packade. Du får ett mejl när de är klara.'; end if;
  if extract(hour from v_lokal) not in (18, 19, 20) or extract(minute from v_lokal) <> 0 or extract(second from v_lokal) <> 0 then
    raise exception 'Välj en tid mellan 18 och 21.';
  end if;
  if p_tid + interval '1 hour' <= now() then raise exception 'Den tiden har redan varit. Välj en senare.'; end if;
  if p_tid > now() + interval '31 days' then raise exception 'Välj en tid inom en månad.'; end if;
  update bestallning set hamttid = p_tid where id = p_id returning * into v_b;
  return v_b;
end $$;

revoke execute on function boka_hamtning(uuid, timestamptz) from public, anon;
grant execute on function boka_hamtning(uuid, timestamptz) to authenticated;
