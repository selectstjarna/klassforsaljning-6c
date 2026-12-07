-- Hämtning bara söndag–torsdag, och sista dagen är 17 december 2026.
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
  if extract(isodow from v_lokal) in (5, 6) then raise exception 'Hämtning går inte på fredagar och lördagar. Välj en annan dag.'; end if;
  if v_lokal::date > date '2026-12-17' then raise exception 'Sista dagen för hämtning är 17 december. Sms:a Joel om det inte passar.'; end if;
  if p_tid + interval '1 hour' <= now() then raise exception 'Den tiden har redan varit. Välj en senare.'; end if;
  update bestallning set hamttid = p_tid where id = p_id returning * into v_b;
  return v_b;
end $$;
