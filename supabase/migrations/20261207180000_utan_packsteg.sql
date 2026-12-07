-- Steget "klar att hämta" tas bort: Joel hinner packa innan köparen kommer.
-- Flödet blir: ny → anmald → betald (Joel har stämt av; köparen får mejl med adressen och bokar
-- en tid för hämtning) → hamtad. Eller avbruten.
-- Hämtadressen ligger i tabellen installning, som ingen kan läsa direkt. Funktionen hamtadress()
-- lämnar ut den bara till admin och till den som har en betald beställning. Adressen läggs in
-- med SQL i varje projekt och står aldrig i repot.
alter table bestallning drop constraint if exists bestallning_status_check;
update bestallning set status = 'betald' where status = 'klar';
alter table bestallning add constraint bestallning_status_check
  check (status in ('ny', 'anmald', 'betald', 'hamtad', 'avbruten'));

create table if not exists installning (
  nyckel text primary key,
  varde  text not null
);
alter table installning enable row level security;
revoke all on installning from anon, authenticated;

create or replace function hamtadress() returns text
language sql stable security definer set search_path = public as $$
  select varde from installning
  where nyckel = 'hamtadress'
    and (ar_admin() or exists (
      select 1 from bestallning where user_id = auth.uid() and status in ('betald', 'hamtad')));
$$;
revoke execute on function hamtadress() from public, anon;
grant execute on function hamtadress() to authenticated;

create or replace function reserverar(p_status text, p_skapad timestamptz) returns boolean
language sql stable as $$
  select p_status in ('anmald', 'betald', 'hamtad')
      or (p_status = 'ny' and p_skapad > now() - interval '60 minutes');
$$;

create or replace function markera_betald(p_id uuid) returns bestallning
language plpgsql security definer set search_path = public as $$
declare
  v_b bestallning;
begin
  select * into v_b from bestallning where id = p_id for update;
  if not found or v_b.user_id is distinct from auth.uid() then raise exception 'Beställningen finns inte.'; end if;
  if v_b.status in ('anmald', 'betald', 'hamtad') then return v_b; end if;
  if v_b.status = 'avbruten' then raise exception 'Beställningen är avbruten. Hör av dig till Joel om du redan har swishat.'; end if;
  if not reserverar(v_b.status, v_b.skapad) then
    perform kontrollera_lager(p_id, 'Reservationen har gått ut och några av varorna hann ta slut. Hör av dig till Joel om du redan har swishat.');
  end if;
  update bestallning set status = 'anmald', anmald = now() where id = p_id returning * into v_b;
  return v_b;
end $$;

-- Hämtning söndag–torsdag kl 18–21, sista dagen 17 december 2026. Går att boka när betalningen är avstämd.
create or replace function boka_hamtning(p_id uuid, p_tid timestamptz) returns bestallning
language plpgsql security definer set search_path = public as $$
declare
  v_b     bestallning;
  v_lokal timestamp := p_tid at time zone 'Europe/Stockholm';
begin
  select * into v_b from bestallning where id = p_id for update;
  if not found or v_b.user_id is distinct from auth.uid() then raise exception 'Beställningen finns inte.'; end if;
  if v_b.status = 'hamtad' then raise exception 'Varorna är redan hämtade.'; end if;
  if v_b.status <> 'betald' then raise exception 'Du kan boka en tid när betalningen är avstämd. Du får ett mejl då.'; end if;
  if extract(hour from v_lokal) not in (18, 19, 20) or extract(minute from v_lokal) <> 0 or extract(second from v_lokal) <> 0 then
    raise exception 'Välj en tid mellan 18 och 21.';
  end if;
  if extract(isodow from v_lokal) in (5, 6) then raise exception 'Hämtning går inte på fredagar och lördagar. Välj en annan dag.'; end if;
  if v_lokal::date > date '2026-12-17' then raise exception 'Sista dagen för hämtning är 17 december. Sms:a Joel om det inte passar.'; end if;
  if p_tid + interval '1 hour' <= now() then raise exception 'Den tiden har redan varit. Välj en senare.'; end if;
  update bestallning set hamttid = p_tid where id = p_id returning * into v_b;
  return v_b;
end $$;

-- Admin byter status, framåt eller bakåt.
create or replace function satt_status(p_id uuid, p_status text) returns bestallning
language plpgsql security definer set search_path = public as $$
declare
  v_b bestallning;
begin
  if not ar_admin() then raise exception 'Bara admin kan ändra status.'; end if;
  if p_status not in ('ny', 'anmald', 'betald', 'hamtad', 'avbruten') then
    raise exception 'Okänd status: %', p_status;
  end if;
  select * into v_b from bestallning where id = p_id for update;
  if not found then raise exception 'Beställningen finns inte.'; end if;

  if not reserverar(v_b.status, v_b.skapad) and reserverar(p_status, v_b.skapad) then
    perform kontrollera_lager(p_id, 'Varorna i beställningen finns inte kvar i lager.');
  end if;

  update bestallning set
    status   = p_status,
    anmald   = case when p_status = 'ny' then null else anmald end,
    betald   = case when p_status in ('betald', 'hamtad') then coalesce(betald, now()) end,
    hamtad   = case when p_status = 'hamtad' then coalesce(hamtad, now()) end,
    avbruten = case when p_status = 'avbruten' then coalesce(avbruten, now()) end
  where id = p_id returning * into v_b;
  return v_b;
end $$;
