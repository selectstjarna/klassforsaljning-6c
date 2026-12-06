-- Klassförsäljning 6C – databasen i Supabase
--
-- Kör hela filen i Supabase: SQL Editor → New query → klistra in → Run.
-- Filen går att köra igen: tabeller och startdata som redan finns lämnas orörda,
-- funktioner och regler skrivs över med den senaste versionen.
--
-- Belopp sparas i öre som heltal. Lagret sparas aldrig som "kvar", utan räknas fram:
-- antal_totalt minus det som ligger i beställningar som inte är avbrutna.

-- ---------------------------------------------------------------------------
-- Tabeller
-- ---------------------------------------------------------------------------

create table if not exists prisgrupp (
  id        text primary key,
  namn      text not null,
  -- En bild för hela gruppen, till exempel ljusa och mörka hängen bredvid varandra.
  bild      text,
  bildtext  text not null default ''
);
alter table prisgrupp add column if not exists bild text;
alter table prisgrupp add column if not exists bildtext text not null default '';

-- Prisnivåer: "1 för 45 kr", "3 för 120 kr". Ett köp får den billigaste kombinationen
-- av nivåerna för det totala antalet i prisgruppen. Saknas nivån 1 går det bara att köpa
-- antal som nivåerna går jämnt upp i (glasunderlägg: 6, 12, 18 …).
create table if not exists prisniva (
  prisgrupp  text not null references prisgrupp(id) on delete cascade,
  antal      int  not null check (antal > 0),
  pris_ore   int  not null check (pris_ore >= 0),
  primary key (prisgrupp, antal)
);

create table if not exists artikel (
  id           text primary key,
  namn         text not null,
  beskrivning  text not null default '',
  prisgrupp    text not null references prisgrupp(id),
  sortering    int  not null default 0,
  synlig       boolean not null default true,
  bild         text,
  -- true: visas som kolumn i motivtabellen. false: egen rad under "Till paketen och granen".
  matris       boolean not null default false
);
alter table artikel add column if not exists matris boolean not null default false;

-- En variant är en artikel i ett visst motiv. Artiklar utan motiv har en variant med tomt motiv.
create table if not exists variant (
  id            text primary key default gen_random_uuid()::text,
  artikel_id    text not null references artikel(id) on delete cascade,
  motiv         text not null default '',
  antal_totalt  int  not null default 0 check (antal_totalt >= 0),
  sortering     int  not null default 0,
  synlig        boolean not null default true,
  bild          text
);

create table if not exists profil (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  namn     text not null,
  epost    text not null,
  barn     text[] not null default '{}',
  skapad   timestamptz not null default now()
);

create table if not exists admin (
  user_id  uuid primary key references auth.users(id) on delete cascade
);

create table if not exists bestallning (
  id           uuid primary key default gen_random_uuid(),
  ordernummer  text not null unique,
  user_id      uuid not null references profil(user_id),
  barn         text not null,
  status       text not null default 'ny',
  summa_ore    int  not null check (summa_ore >= 0),
  rabatt_ore   int  not null default 0,
  skapad       timestamptz not null default now(),
  betald       timestamptz,
  skickad      timestamptz,
  avbruten     timestamptz
);
create index if not exists bestallning_user_idx on bestallning(user_id);

-- Betalflödet: ny (beställd) → anmald (köparen säger att den har swishat) → betald (Joel har
-- stämt av) → skickad (till skolan) → mottagen (köparen har fått varorna). Eller avbruten.
alter table bestallning add column if not exists anmald       timestamptz;
alter table bestallning add column if not exists mottagen     timestamptz;
alter table bestallning add column if not exists mejl_betald  timestamptz;  -- när mejlet om betalningen gick
alter table bestallning add column if not exists mejl_skickad timestamptz;  -- när mejlet om leveransen gick
alter table bestallning drop constraint if exists bestallning_status_check;
alter table bestallning add constraint bestallning_status_check
  check (status in ('ny', 'anmald', 'betald', 'skickad', 'mottagen', 'avbruten'));

create table if not exists bestallning_rad (
  bestallning_id  uuid not null references bestallning(id) on delete cascade,
  variant_id      text not null references variant(id),
  antal           int  not null check (antal > 0),
  primary key (bestallning_id, variant_id)
);
create index if not exists bestallning_rad_variant_idx on bestallning_rad(variant_id);

-- Joels egen avstämning av barnnamnen mot klasslistan. Syns bara för admin.
create table if not exists barn_avstamning (
  namn_norm   text primary key,
  status      text not null default 'ok' check (status in ('ok', 'oklart')),
  anteckning  text not null default ''
);

-- ---------------------------------------------------------------------------
-- Hjälpfunktioner
-- ---------------------------------------------------------------------------

create or replace function ar_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admin where user_id = auth.uid());
$$;

-- Lägsta pris i öre för exakt p_antal i prisgruppen, eller null om antalet inte går att köpa.
create or replace function gruppris(p_grupp text, p_antal int) returns int
language plpgsql stable set search_path = public as $$
declare
  n      int[];
  p      int[];
  kost   int[];
  k      int;
  i      int;
  basta  int;
begin
  if p_antal <= 0 then return 0; end if;
  select array_agg(antal order by antal), array_agg(pris_ore order by antal)
    into n, p from prisniva where prisgrupp = p_grupp;
  if n is null then return null; end if;
  kost := array_fill(null::int, array[p_antal + 1], array[0]);
  kost[0] := 0;
  for k in 1..p_antal loop
    basta := null;
    for i in 1..array_length(n, 1) loop
      if n[i] <= k and kost[k - n[i]] is not null
         and (basta is null or kost[k - n[i]] + p[i] < basta) then
        basta := kost[k - n[i]] + p[i];
      end if;
    end loop;
    kost[k] := basta;
  end loop;
  return kost[p_antal];
end $$;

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

create or replace function ny_ordernummer() returns text
language plpgsql volatile set search_path = public as $$
declare
  alfabet  constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  nr       text;
begin
  loop
    nr := '';
    for i in 1..4 loop
      nr := nr || substr(alfabet, 1 + floor(random() * length(alfabet))::int, 1);
    end loop;
    exit when not exists (select 1 from bestallning where ordernummer = nr);
  end loop;
  return nr;
end $$;

-- ---------------------------------------------------------------------------
-- Funktioner som sidan anropar
-- ---------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------
-- Behörigheter och radregler
-- ---------------------------------------------------------------------------

alter table prisgrupp        enable row level security;
alter table prisniva         enable row level security;
alter table artikel          enable row level security;
alter table variant          enable row level security;
alter table profil           enable row level security;
alter table admin            enable row level security;
alter table bestallning      enable row level security;
alter table bestallning_rad  enable row level security;
alter table barn_avstamning  enable row level security;

grant usage on schema public to anon, authenticated;
grant select on prisgrupp, prisniva, artikel, variant to anon, authenticated;
grant insert, update, delete on prisgrupp, prisniva, artikel, variant to authenticated;
grant select on profil, bestallning, bestallning_rad to authenticated;
grant select, insert, update, delete on barn_avstamning to authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on function lager() to anon, authenticated;
grant execute on function ar_admin(), gruppris(text, int), spara_profil(text, text[]),
  lagg_bestallning(text, jsonb), avbryt_bestallning(uuid), satt_status(uuid, text),
  markera_betald(uuid), markera_mottagen(uuid)
  to authenticated;

do $$
declare t text;
begin
  -- Sortiment och priser: alla läser, admin ändrar.
  foreach t in array array['prisgrupp', 'prisniva', 'artikel', 'variant'] loop
    execute format('drop policy if exists alla_laser on %I', t);
    execute format('create policy alla_laser on %I for select using (true)', t);
    execute format('drop policy if exists admin_andrar on %I', t);
    execute format('create policy admin_andrar on %I for all to authenticated using (ar_admin()) with check (ar_admin())', t);
  end loop;
end $$;

drop policy if exists egen_eller_admin on profil;
create policy egen_eller_admin on profil for select to authenticated
  using (user_id = auth.uid() or ar_admin());

drop policy if exists egen_eller_admin on bestallning;
create policy egen_eller_admin on bestallning for select to authenticated
  using (user_id = auth.uid() or ar_admin());

drop policy if exists egen_eller_admin on bestallning_rad;
create policy egen_eller_admin on bestallning_rad for select to authenticated
  using (exists (select 1 from bestallning b where b.id = bestallning_id
                 and (b.user_id = auth.uid() or ar_admin())));

drop policy if exists bara_admin on barn_avstamning;
create policy bara_admin on barn_avstamning for all to authenticated
  using (ar_admin()) with check (ar_admin());

-- Tabellen admin har inga regler alls: den går bara att ändra från SQL Editor.

-- ---------------------------------------------------------------------------
-- Startdata
-- ---------------------------------------------------------------------------

insert into prisgrupp (id, namn, bild, bildtext) values
  ('hangen',    'Hängen', 'img/hangen-jamforelse.jpg', 'Ljusa (björkplywood) till vänster, mörka (MDF) till höger.')
on conflict (id) do nothing;

insert into prisgrupp (id, namn) values
  ('coasters',  'Glasunderlägg'),
  ('kakformar', 'Kakformar'),
  ('etiketter', 'Etiketter'),
  ('stjarnor',  'Julstjärnor'),
  ('elefant',   'Stjärnhängen med elefant'),
  ('band',      'Luciaband och hårband')
on conflict (id) do nothing;

insert into prisniva (prisgrupp, antal, pris_ore) values
  ('hangen',     1,  4500),
  ('hangen',     3, 12000),
  ('coasters',   1,  4500),
  ('coasters',   4, 15000),
  ('coasters',   6, 18000),
  ('kakformar',  1,  4500),
  ('kakformar',  3, 12000),
  ('etiketter',  1,  6500),
  ('stjarnor',   1, 10000),
  ('elefant',    1, 10000),
  ('band',       1,  3500)
on conflict (prisgrupp, antal) do nothing;

insert into artikel (id, namn, beskrivning, prisgrupp, sortering, synlig, matris) values
  ('ljusa',          'Ljusa hängen',             'Julgranshänge i ljus björkplywood, med rött band.',     'hangen',    10, true, true),
  ('morka',          'Mörka hängen',             'Julgranshänge i mörk MDF, med rött band.',              'hangen',    20, true, true),
  ('coasters-runda', 'Runda glasunderlägg',      'Runt glasunderlägg i björkplywood. Graverat med byggnaden, dess namn, arkitekt och årtal.',     'coasters',  30, true, true),
  ('coasters-tak',   'Takformade glasunderlägg', 'Glasunderlägg i björkplywood, utskuret efter byggnadens takprofil. Graverat med namn, arkitekt och årtal.', 'coasters', 35, true, true),
  ('kakformar',      'Kakformar',                '3D-printad pepparkaksform i två delar: utstickaren skär ut kakan och stämpeln trycker in motivet.',            'kakformar', 40, true, true),
  ('etiketter',      'Etiketter, 10-pack',       '10 paketetiketter med blandade motiv, God Jul-text och snöre.',        'etiketter', 50, true, false),
  ('julstjarna',     'Julstjärna',               'Flätad stjärna av jute, med snöre att hänga upp den i.', 'stjarnor',  60, true, false),
  ('elefantstjarna', 'Stjärnhänge med elefant',  'Röd stjärna i lera med vit elefant och rött band, i cellofanpåse.', 'elefant', 65, true, false),
  ('band',           'Luciaband / hårband',      'Rött sidenband att ha som luciaband eller i håret.',    'band',      70, true, false)
on conflict (id) do nothing;

-- Lagret enligt inventeringen 6 december, per artikel och motiv.
with motiv(nr, namn, nyckel) as (values
  (1, 'Stadsbiblioteket',   'stadsbiblioteket'),
  (2, 'Norra tornen',       'norra-tornen'),
  (3, 'Sven-Harrys',        'sven-harrys'),
  (4, 'Bonniers konsthall', 'bonniers-konsthall'),
  (5, 'S:t Matteus kyrka',  'matteuskyrkan'),
  (6, 'Gustav Vasa kyrka',  'gustav-vasa-kyrka'),
  (7, 'Karlbergs slott',    'karlbergs-slott'),
  (8, 'Koppartälten',       'koppartalten'),
  (9, 'Tunnelbanestjärnan', 't-banan')
), lager(artikel, nyckel, antal) as (values
  ('ljusa', 'bonniers-konsthall', 12),
  ('ljusa', 'gustav-vasa-kyrka', 11),
  ('ljusa', 'karlbergs-slott', 19),
  ('ljusa', 'koppartalten', 18),
  ('ljusa', 'norra-tornen', 10),
  ('ljusa', 'matteuskyrkan', 3),
  ('ljusa', 'stadsbiblioteket', 0),
  ('ljusa', 'sven-harrys', 14),
  ('ljusa', 't-banan', 13),
  ('morka', 'bonniers-konsthall', 17),
  ('morka', 'gustav-vasa-kyrka', 1),
  ('morka', 'karlbergs-slott', 14),
  ('morka', 'koppartalten', 0),
  ('morka', 'norra-tornen', 4),
  ('morka', 'matteuskyrkan', 10),
  ('morka', 'stadsbiblioteket', 0),
  ('morka', 'sven-harrys', 19),
  ('morka', 't-banan', 3),
  ('kakformar', 'bonniers-konsthall', 5),
  ('kakformar', 'gustav-vasa-kyrka', 2),
  ('kakformar', 'karlbergs-slott', 5),
  ('kakformar', 'koppartalten', 1),
  ('kakformar', 'norra-tornen', 2),
  ('kakformar', 'matteuskyrkan', 5),
  ('kakformar', 'stadsbiblioteket', 1),
  ('kakformar', 'sven-harrys', 6),
  ('coasters-runda', 'bonniers-konsthall', 8),
  ('coasters-runda', 'gustav-vasa-kyrka', 8),
  ('coasters-runda', 'karlbergs-slott', 8),
  ('coasters-runda', 'koppartalten', 9),
  ('coasters-runda', 'norra-tornen', 9),
  ('coasters-runda', 'matteuskyrkan', 8),
  ('coasters-runda', 'stadsbiblioteket', 7),
  ('coasters-runda', 'sven-harrys', 8),
  ('coasters-runda', 't-banan', 8),
  ('coasters-tak', 'bonniers-konsthall', 5),
  ('coasters-tak', 'gustav-vasa-kyrka', 6),
  ('coasters-tak', 'karlbergs-slott', 3),
  ('coasters-tak', 'koppartalten', 3),
  ('coasters-tak', 'norra-tornen', 2),
  ('coasters-tak', 'matteuskyrkan', 3),
  ('coasters-tak', 'stadsbiblioteket', 3),
  ('coasters-tak', 'sven-harrys', 4),
  ('coasters-tak', 't-banan', 1)
)
insert into variant (id, artikel_id, motiv, antal_totalt, sortering)
select l.artikel || '-' || m.nyckel, l.artikel, m.namn, l.antal, m.nr
from lager l join motiv m on m.nyckel = l.nyckel
on conflict (id) do nothing;

-- Gruppbild för kakformarna: stämpel och utstickare bredvid varandra.
update prisgrupp set bild = 'img/kakformar-set.jpg', bildtext = 'Stämpel och utstickare, här S:t Matteus kyrka. Stämpeln är spegelvänd så att motivet blir rättvänt på kakan.'
where id = 'kakformar' and bild is null;

-- Etiketterna säljs som 10-pack med blandade motiv: 200 st blir 20 pack.
-- Fördelningen av stjärnor (4) och band (13) mellan varianterna är preliminär.
insert into variant (id, artikel_id, motiv, antal_totalt, sortering, bild) values
  ('etiketter',             'etiketter',      '',           20, 1, null),
  ('julstjarna-sackvav',    'julstjarna',     'Säckväv',     2, 1, 'img/julstjarna-sackvav.jpg'),
  ('julstjarna-sadelgjord', 'julstjarna',     'Sadelgjord',  2, 2, 'img/julstjarna-sadelgjord.jpg'),
  ('elefantstjarna',        'elefantstjarna', '',            5, 1, 'img/elefantstjarna.jpg'),
  ('band-smalt',            'band',           '4 cm brett, 2 m långt',    7, 1, 'img/band-smalt.jpg'),
  ('band-brett',            'band',           '6 cm brett, 2,5 m långt',  6, 2, 'img/band-brett.jpg')
on conflict (id) do nothing;

-- Fotona läggs in sist, när alla varianter finns.
-- Foton per motiv. De mörka hängena av Stadsbiblioteket och Koppartälten är framräknade
-- från de ljusa (de mörka är slutsålda), så att alla bilder ser likadana ut.
update variant set bild = f.bild
from (values
  ('ljusa-stadsbiblioteket', 'img/ljusa-stadsbiblioteket.jpg'),
  ('ljusa-norra-tornen', 'img/ljusa-norra-tornen.jpg'),
  ('ljusa-sven-harrys', 'img/ljusa-sven-harrys.jpg'),
  ('ljusa-bonniers-konsthall', 'img/ljusa-bonniers-konsthall.jpg'),
  ('ljusa-matteuskyrkan', 'img/ljusa-matteuskyrkan.jpg'),
  ('ljusa-gustav-vasa-kyrka', 'img/ljusa-gustav-vasa-kyrka.jpg'),
  ('ljusa-karlbergs-slott', 'img/ljusa-karlbergs-slott.jpg'),
  ('ljusa-koppartalten', 'img/ljusa-koppartalten.jpg'),
  ('ljusa-t-banan', 'img/ljusa-t-banan.jpg'),
  ('morka-stadsbiblioteket', 'img/morka-stadsbiblioteket.jpg'),
  ('morka-norra-tornen', 'img/morka-norra-tornen.jpg'),
  ('morka-sven-harrys', 'img/morka-sven-harrys.jpg'),
  ('morka-bonniers-konsthall', 'img/morka-bonniers-konsthall.jpg'),
  ('morka-matteuskyrkan', 'img/morka-matteuskyrkan.jpg'),
  ('morka-gustav-vasa-kyrka', 'img/morka-gustav-vasa-kyrka.jpg'),
  ('morka-karlbergs-slott', 'img/morka-karlbergs-slott.jpg'),
  ('morka-koppartalten', 'img/morka-koppartalten.jpg'),
  ('morka-t-banan', 'img/morka-t-banan.jpg'),
  ('coasters-runda-stadsbiblioteket', 'img/coasters-runda-stadsbiblioteket.jpg'),
  ('coasters-runda-norra-tornen', 'img/coasters-runda-norra-tornen.jpg'),
  ('coasters-runda-sven-harrys', 'img/coasters-runda-sven-harrys.jpg'),
  ('coasters-runda-bonniers-konsthall', 'img/coasters-runda-bonniers-konsthall.jpg'),
  ('coasters-runda-matteuskyrkan', 'img/coasters-runda-matteuskyrkan.jpg'),
  ('coasters-runda-gustav-vasa-kyrka', 'img/coasters-runda-gustav-vasa-kyrka.jpg'),
  ('coasters-runda-karlbergs-slott', 'img/coasters-runda-karlbergs-slott.jpg'),
  ('coasters-runda-koppartalten', 'img/coasters-runda-koppartalten.jpg'),
  ('coasters-runda-t-banan', 'img/coasters-runda-t-banan.jpg'),
  ('coasters-tak-stadsbiblioteket', 'img/coasters-tak-stadsbiblioteket.jpg'),
  ('coasters-tak-sven-harrys', 'img/coasters-tak-sven-harrys.jpg'),
  ('coasters-tak-bonniers-konsthall', 'img/coasters-tak-bonniers-konsthall.jpg'),
  ('coasters-tak-matteuskyrkan', 'img/coasters-tak-matteuskyrkan.jpg'),
  ('coasters-tak-gustav-vasa-kyrka', 'img/coasters-tak-gustav-vasa-kyrka.jpg'),
  ('coasters-tak-karlbergs-slott', 'img/coasters-tak-karlbergs-slott.jpg'),
  ('coasters-tak-norra-tornen', 'img/coasters-tak-norra-tornen.jpg'),
  ('kakformar-gustav-vasa-kyrka', 'img/kakformar-gustav-vasa-kyrka.jpg'),
  ('kakformar-koppartalten', 'img/kakformar-koppartalten.jpg'),
  ('kakformar-norra-tornen', 'img/kakformar-norra-tornen.jpg'),
  ('kakformar-bonniers-konsthall', 'img/kakformar-bonniers-konsthall.jpg'),
  ('kakformar-karlbergs-slott', 'img/kakformar-karlbergs-slott.jpg'),
  ('kakformar-sven-harrys', 'img/kakformar-sven-harrys.jpg'),
  ('kakformar-matteuskyrkan', 'img/kakformar-matteuskyrkan.jpg'),
  ('kakformar-stadsbiblioteket', 'img/kakformar-stadsbiblioteket.jpg'),
  ('etiketter', 'img/etiketter.jpg'),
  ('coasters-tak-koppartalten', 'img/coasters-tak-koppartalten.jpg'),
  ('coasters-tak-t-banan', 'img/coasters-tak-t-banan.jpg')
) as f(id, bild)
where variant.id = f.id and variant.bild is null;
