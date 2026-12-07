-- Vasastansmotiven (hängen, glasunderlägg och kakformar) kan vi göra fler av. För de artiklarna
-- visas inte lagret för köparen, och det går att beställa fler än vi har. Admin ser fortfarande
-- lagret, och det som är beställt utöver lagret markeras där. Övriga varor (etiketter, stjärnor,
-- band) stoppas som förut när de tar slut. Inställningen sitter per artikel (efterbestallning)
-- och kan slås av på adminsidan när det är dags att sälja slut lagret.
-- Dessutom: 4 glasunderlägg kostar 140 kr i stället för 150 kr.
alter table artikel add column if not exists efterbestallning boolean not null default false;
update artikel set efterbestallning = true
  where id in ('ljusa', 'morka', 'kakformar', 'coasters-runda', 'coasters-tak');

update prisniva set pris_ore = 14000 where prisgrupp = 'coasters' and antal = 4;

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
           a.namn as artikel, v.motiv, l.kvar, a.efterbestallning
    from _rader r
    left join variant v on v.id = r.variant_id
    left join artikel a on a.id = v.artikel_id
    left join lager() l on l.variant_id = r.variant_id
  loop
    if v_rad.finns is null or not v_rad.saljs then
      raise exception 'En av varorna säljs inte längre. Ladda om sidan.';
    end if;
    if not v_rad.efterbestallning and v_rad.antal > v_rad.kvar then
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

create or replace function kontrollera_lager(p_id uuid, p_fel text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from variant where id in (select variant_id from bestallning_rad where bestallning_id = p_id)
    order by id for update;
  if exists (
    select 1 from bestallning_rad r join lager() l on l.variant_id = r.variant_id
    join variant v on v.id = r.variant_id join artikel a on a.id = v.artikel_id
    where r.bestallning_id = p_id and l.kvar < r.antal and not a.efterbestallning) then
    raise exception '%', p_fel;
  end if;
end $$;
