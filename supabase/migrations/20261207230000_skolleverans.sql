-- Leverans via skolan i stället för hämtning hos Joel. Joel packar en påse per beställning och
-- skickar med sin dotter till skolan, där hon lämnar den till barnet som köparen köpt av.
-- Statusen hamtad betyder nu att påsen är lämnad i skolan. När Joel markerar det får köparen ett
-- mejl, och mejl_lamnad visar när det gick. Tidsbokningen (hamttid, boka_hamtning) och
-- hämtadressen används inte längre av sidan men ligger kvar i databasen.
alter table bestallning add column if not exists mejl_lamnad timestamptz;
