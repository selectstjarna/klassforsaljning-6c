-- Betalflödet. Barnet är den man köper av (förnamn); obetalda beställningar håller varorna i 60 minuter.
--
-- Betalflödet: ny (beställd) → anmald (köparen säger att den har swishat) → betald (Joel har
-- stämt av) → skickad (till skolan) → mottagen (köparen har fått varorna). Eller avbruten.
alter table bestallning add column if not exists anmald       timestamptz;
alter table bestallning add column if not exists mottagen     timestamptz;
alter table bestallning add column if not exists mejl_betald  timestamptz;  -- när mejlet om betalningen gick
alter table bestallning add column if not exists mejl_skickad timestamptz;  -- när mejlet om leveransen gick
alter table bestallning drop constraint if exists bestallning_status_check;
alter table bestallning add constraint bestallning_status_check
  check (status in ('ny', 'anmald', 'betald', 'skickad', 'mottagen', 'avbruten'));

-- Håller beställningen varor? En ny beställning reserverar i 60 minuter. Har köparen inte
-- anmält betalningen till dess släpps varorna. (Samma tid står i web/js/ui.js, RESERVATION_MIN.)
create or replace function reserverar(p_status text, p_skapad timestamptz) returns boolean
language sql stable as $$
  select p_status in ('anmald', 'betald', 'skickad', 'mottagen')
      or (p_status = 'ny' and p_skapad > now() - interval '60 minutes');
$$;

-- Antal kvar per variant. Läsbar för alla, även den som inte är inloggad.
create or replace function lager() returns table (variant_id text, kvar int)
language sql stable security definer set search_path = public as $$
  select v.id,
         (v.antal_totalt - coalesce((
            select sum(r.antal)
            from bestallning_rad r join bestallning b on b.id = r.bestallning_id
            where r.variant_id = v.id and reserverar(b.status, b.skapad)), 0))::int
  from variant v;
$$;

-- Skapar eller uppdaterar den inloggades profil. E-posten tas från inloggningen.
create or replace function spara_profil(p_namn text, p_barn text[]) returns profil
language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_epost  text := auth.jwt() ->> 'email';
  v_barn   text[];
  v_p      profil;
begin
  if v_uid is null then raise exception 'Du behöver logga in först.'; end if;
  if coalesce(trim(p_namn), '') = '' then raise exception 'Skriv ditt namn.'; end if;
  select coalesce(array_agg(distinct trim(b)), '{}') into v_barn
    from unnest(coalesce(p_barn, '{}')) b where trim(b) <> '';
  insert into profil (user_id, namn, epost, barn)
    values (v_uid, trim(p_namn), coalesce(v_epost, ''), v_barn)
  on conflict (user_id) do update
    set namn = excluded.namn,
        barn = case when p_barn is null then profil.barn else excluded.barn end,
        epost = case when excluded.epost <> '' then excluded.epost else profil.epost end
  returning * into v_p;
  return v_p;
end $$;

-- Lägger en beställning. p_rader: [{"variant_id": "...", "antal": 2}, …]
-- Priset räknas här, inte i webbläsaren. Lagret låses så att två föräldrar inte
-- kan köpa samma sista vara.
create or replace function lagg_bestallning(p_barn text, p_rader jsonb) returns bestallning
language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_rad     record;
  v_grupp   record;
  v_pris    int;
  v_summa   int := 0;
  v_brutto  int := 0;
  v_b       bestallning;
begin
  if v_uid is null then raise exception 'Du behöver logga in först.'; end if;
  if not exists (select 1 from profil where user_id = v_uid) then
    raise exception 'Fyll i ditt namn under Konto först.';
  end if;
  if coalesce(trim(p_barn), '') = '' then
    raise exception 'Skriv vilket barn du köper av.';
  end if;

  create temp table if not exists _rader (variant_id text primary key, antal int) on commit drop;
  delete from _rader where true;  -- "where true": Supabase (pg_safeupdate) vägrar DELETE utan WHERE
  insert into _rader
    select x.variant_id, sum(x.antal)::int
    from jsonb_to_recordset(coalesce(p_rader, '[]'::jsonb)) as x(variant_id text, antal int)
    where x.antal > 0
    group by x.variant_id;
  if not exists (select 1 from _rader) then raise exception 'Varukorgen är tom.'; end if;

  -- Lås varianterna i fast ordning så att samtidiga beställningar väntar på varandra.
  perform 1 from variant where id in (select variant_id from _rader) order by id for update;

  for v_rad in
    select r.variant_id, r.antal, v.id as finns, v.synlig and a.synlig as saljs,
           a.namn as artikel, v.motiv, l.kvar
    from _rader r
    left join variant v on v.id = r.variant_id
    left join artikel a on a.id = v.artikel_id
    left join lager() l on l.variant_id = r.variant_id
  loop
    if v_rad.finns is null or not v_rad.saljs then
      raise exception 'En av varorna säljs inte längre. Ladda om sidan.';
    end if;
    if v_rad.antal > v_rad.kvar then
      raise exception '%: det finns bara % kvar.',
        v_rad.artikel || case when v_rad.motiv <> '' then ', ' || v_rad.motiv else '' end,
        greatest(v_rad.kvar, 0);
    end if;
  end loop;

  for v_grupp in
    select a.prisgrupp, g.namn, sum(r.antal)::int as antal
    from _rader r join variant v on v.id = r.variant_id join artikel a on a.id = v.artikel_id
    join prisgrupp g on g.id = a.prisgrupp
    group by a.prisgrupp, g.namn
  loop
    v_pris := gruppris(v_grupp.prisgrupp, v_grupp.antal);
    if v_pris is null then
      raise exception '% går inte att köpa % st. Se priserna på sidan.', v_grupp.namn, v_grupp.antal;
    end if;
    v_summa := v_summa + v_pris;
    v_brutto := v_brutto + coalesce(
      (select pris_ore * v_grupp.antal from prisniva where prisgrupp = v_grupp.prisgrupp and antal = 1),
      v_pris);
  end loop;

  insert into bestallning (ordernummer, user_id, barn, summa_ore, rabatt_ore)
    values (ny_ordernummer(), v_uid, trim(p_barn), v_summa, greatest(v_brutto - v_summa, 0))
    returning * into v_b;
  insert into bestallning_rad (bestallning_id, variant_id, antal)
    select v_b.id, variant_id, antal from _rader;

  update profil set barn = array_append(barn, trim(p_barn))
    where user_id = v_uid and not (trim(p_barn) = any (barn));
  return v_b;
end $$;

-- Föräldern kan avbryta en obetald beställning. Admin kan avbryta vilken som helst.
create or replace function avbryt_bestallning(p_id uuid) returns bestallning
language plpgsql security definer set search_path = public as $$
declare
  v_b bestallning;
begin
  select * into v_b from bestallning where id = p_id for update;
  if not found then raise exception 'Beställningen finns inte.'; end if;
  if not ar_admin() then
    if v_b.user_id is distinct from auth.uid() then raise exception 'Beställningen finns inte.'; end if;
    if v_b.status <> 'ny' then
      raise exception 'Du har redan anmält betalningen. Hör av dig till Joel om du vill ändra beställningen.';
    end if;
  end if;
  if v_b.status = 'avbruten' then return v_b; end if;
  update bestallning set status = 'avbruten', avbruten = now() where id = p_id returning * into v_b;
  return v_b;
end $$;

-- Låser varianterna i en beställning och kontrollerar att varorna finns, för en beställning
-- som inte håller några varor just nu (avbruten eller med utgången reservation).
create or replace function kontrollera_lager(p_id uuid, p_fel text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from variant where id in (select variant_id from bestallning_rad where bestallning_id = p_id)
    order by id for update;
  if exists (
    select 1 from bestallning_rad r join lager() l on l.variant_id = r.variant_id
    where r.bestallning_id = p_id and l.kvar < r.antal) then
    raise exception '%', p_fel;
  end if;
end $$;

-- Köparen säger att den har swishat. Har reservationen gått ut går det bara om varorna finns kvar.
create or replace function markera_betald(p_id uuid) returns bestallning
language plpgsql security definer set search_path = public as $$
declare
  v_b bestallning;
begin
  select * into v_b from bestallning where id = p_id for update;
  if not found or v_b.user_id is distinct from auth.uid() then raise exception 'Beställningen finns inte.'; end if;
  if v_b.status in ('anmald', 'betald', 'skickad', 'mottagen') then return v_b; end if;
  if v_b.status = 'avbruten' then raise exception 'Beställningen är avbruten. Hör av dig till Joel om du redan har swishat.'; end if;
  if not reserverar(v_b.status, v_b.skapad) then
    perform kontrollera_lager(p_id, 'Reservationen har gått ut och några av varorna hann ta slut. Hör av dig till Joel om du redan har swishat.');
  end if;
  update bestallning set status = 'anmald', anmald = now() where id = p_id returning * into v_b;
  return v_b;
end $$;

-- Köparen bekräftar att varorna har kommit fram.
create or replace function markera_mottagen(p_id uuid) returns bestallning
language plpgsql security definer set search_path = public as $$
declare
  v_b bestallning;
begin
  select * into v_b from bestallning where id = p_id for update;
  if not found or v_b.user_id is distinct from auth.uid() then raise exception 'Beställningen finns inte.'; end if;
  if v_b.status = 'mottagen' then return v_b; end if;
  if v_b.status <> 'skickad' then raise exception 'Varorna är inte skickade än.'; end if;
  update bestallning set status = 'mottagen', mottagen = now() where id = p_id returning * into v_b;
  return v_b;
end $$;

-- Admin byter status, framåt eller bakåt.
create or replace function satt_status(p_id uuid, p_status text) returns bestallning
language plpgsql security definer set search_path = public as $$
declare
  v_b bestallning;
begin
  if not ar_admin() then raise exception 'Bara admin kan ändra status.'; end if;
  if p_status not in ('ny', 'anmald', 'betald', 'skickad', 'mottagen', 'avbruten') then
    raise exception 'Okänd status: %', p_status;
  end if;
  select * into v_b from bestallning where id = p_id for update;
  if not found then raise exception 'Beställningen finns inte.'; end if;

  -- Börjar beställningen hålla varor igen (efter avbrott eller utgången reservation)?
  if not reserverar(v_b.status, v_b.skapad) and reserverar(p_status, v_b.skapad) then
    perform kontrollera_lager(p_id, 'Varorna i beställningen finns inte kvar i lager.');
  end if;

  update bestallning set
    status   = p_status,
    anmald   = case when p_status = 'ny' then null else anmald end,
    betald   = case when p_status in ('betald', 'skickad', 'mottagen') then coalesce(betald, now()) end,
    skickad  = case when p_status in ('skickad', 'mottagen') then coalesce(skickad, now()) end,
    mottagen = case when p_status = 'mottagen' then coalesce(mottagen, now()) end,
    avbruten = case when p_status = 'avbruten' then coalesce(avbruten, now()) end
  where id = p_id returning * into v_b;
  return v_b;
end $$;

-- Behörigheter för de nya funktionerna. Hjälpfunktionerna anropas bara inifrån andra funktioner.
revoke execute on function reserverar(text, timestamptz), kontrollera_lager(uuid, text) from public, anon, authenticated;
revoke execute on function markera_betald(uuid), markera_mottagen(uuid) from public, anon;
grant execute on function markera_betald(uuid), markera_mottagen(uuid) to authenticated;
