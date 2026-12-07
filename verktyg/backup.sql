-- Samma backup som verktyg/backup.py, men som en enda fråga. Claude kör den med Supabase-verktyget
-- execute_sql före varje ändring i den riktiga databasen och sparar svaret som en JSON-fil i
-- Joels backupmapp (Dropbox, Julmarknad 2026/Databasbackup). Lägg aldrig filen i repot.
-- Här är också admin-listan och installning (hämtadressen) med, som backup.py inte kan läsa.
select json_build_object(
  'tagen', to_char(now() at time zone 'Europe/Stockholm', 'YYYY-MM-DD"T"HH24:MI:SS'),
  'kalla', 'backup.sql',
  'tabeller', json_build_object(
    'artikel',         (select coalesce(json_agg(t), '[]') from artikel t),
    'variant',         (select coalesce(json_agg(t), '[]') from variant t),
    'prisgrupp',       (select coalesce(json_agg(t), '[]') from prisgrupp t),
    'prisniva',        (select coalesce(json_agg(t), '[]') from prisniva t),
    'profil',          (select coalesce(json_agg(t), '[]') from profil t),
    'bestallning',     (select coalesce(json_agg(t), '[]') from bestallning t),
    'bestallning_rad', (select coalesce(json_agg(t), '[]') from bestallning_rad t),
    'barn_avstamning', (select coalesce(json_agg(t), '[]') from barn_avstamning t),
    'admin',           (select coalesce(json_agg(t), '[]') from admin t),
    'installning',     (select coalesce(json_agg(t), '[]') from installning t)
  )
) as backup;
