-- Ändringar efter korrläsningen 7 december 2026. Nya priser: glasunderlägg 35 kr eller 4 för 120 kr
-- (nivån 6 för 180 kr gav ingen rabatt längre och tas bort), stjärnhänge med elefant 40 kr.
insert into prisniva (prisgrupp, antal, pris_ore) values
  ('coasters', 1, 3500), ('coasters', 4, 12000), ('elefant', 1, 4000)
on conflict (prisgrupp, antal) do update set pris_ore = excluded.pris_ore;
delete from prisniva where prisgrupp = 'coasters' and antal = 6;

-- Etiketterna: bilden visar de 9 motiven, men paketet har 10 etiketter i blandade motiv.
update artikel set beskrivning = '10 paketetiketter med God Jul-text och snöre, i blandade motiv. Bilden visar de 9 motiven.'
where id = 'etiketter';
