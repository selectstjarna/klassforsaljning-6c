-- Köparen hämtar varorna hos Joel i stället för att de skickas med barnen till skolan.
-- Flödet blir: ny → anmald → betald (Joel har stämt av, mejl) → klar (packad och klar att hämta,
-- mejl med adressen) → hamtad (Joel markerar när köparen har varit där). Eller avbruten.
-- Barnet finns kvar på beställningen: det är barnet man köper av, för att räkna vem som sålt.
-- Kolumnerna skickad, mottagen och mejl_skickad används inte längre men får ligga kvar.
alter table bestallning add column if not exists klar      timestamptz;  -- packad och klar att hämta
alter table bestallning add column if not exists hamtad    timestamptz;
alter table bestallning add column if not exists mejl_klar timestamptz;  -- när mejlet om upphämtningen gick

alter table bestallning drop constraint if exists bestallning_status_check;
update bestallning set status = 'klar', klar = coalesce(klar, skickad, now()), mejl_klar = coalesce(mejl_klar, mejl_skickad)
  where status = 'skickad';
update bestallning set status = 'hamtad', klar = coalesce(klar, skickad, now()), hamtad = coalesce(hamtad, mottagen, now()),
  mejl_klar = coalesce(mejl_klar, mejl_skickad)
  where status = 'mottagen';
alter table bestallning add constraint bestallning_status_check
  check (status in ('ny', 'anmald', 'betald', 'klar', 'hamtad', 'avbruten'));

create or replace function reserverar(p_status text, p_skapad timestamptz) returns boolean
language sql stable as $$
  select p_status in ('anmald', 'betald', 'klar', 'hamtad')
      or (p_status = 'ny' and p_skapad > now() - interval '60 minutes');
$$;

create or replace function markera_betald(p_id uuid) returns bestallning
language plpgsql security definer set search_path = public as $$
declare
  v_b bestallning;
begin
  select * into v_b from bestallning where id = p_id for update;
  if not found or v_b.user_id is distinct from auth.uid() then raise exception 'Beställningen finns inte.'; end if;
  if v_b.status in ('anmald', 'betald', 'klar', 'hamtad') then return v_b; end if;
  if v_b.status = 'avbruten' then raise exception 'Beställningen är avbruten. Hör av dig till Joel om du redan har swishat.'; end if;
  if not reserverar(v_b.status, v_b.skapad) then
    perform kontrollera_lager(p_id, 'Reservationen har gått ut och några av varorna hann ta slut. Hör av dig till Joel om du redan har swishat.');
  end if;
  update bestallning set status = 'anmald', anmald = now() where id = p_id returning * into v_b;
  return v_b;
end $$;

-- Köparen markerar inte längre själv att varorna har kommit: Joel markerar Hämtad.
drop function if exists markera_mottagen(uuid);

-- Admin byter status, framåt eller bakåt.
create or replace function satt_status(p_id uuid, p_status text) returns bestallning
language plpgsql security definer set search_path = public as $$
declare
  v_b bestallning;
begin
  if not ar_admin() then raise exception 'Bara admin kan ändra status.'; end if;
  if p_status not in ('ny', 'anmald', 'betald', 'klar', 'hamtad', 'avbruten') then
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
    betald   = case when p_status in ('betald', 'klar', 'hamtad') then coalesce(betald, now()) end,
    klar     = case when p_status in ('klar', 'hamtad') then coalesce(klar, now()) end,
    hamtad   = case when p_status = 'hamtad' then coalesce(hamtad, now()) end,
    avbruten = case when p_status = 'avbruten' then coalesce(avbruten, now()) end
  where id = p_id returning * into v_b;
  return v_b;
end $$;
