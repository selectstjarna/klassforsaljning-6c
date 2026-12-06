-- Kör en gång i Supabase → SQL Editor (6 dec 2026): nya texter och priser för glasunderläggen.
-- Säker att köra flera gånger.

insert into prisniva (prisgrupp, antal, pris_ore) values ('coasters', 1, 4500), ('coasters', 4, 15000), ('coasters', 6, 18000)
on conflict (prisgrupp, antal) do update set pris_ore = excluded.pris_ore;

update artikel set beskrivning = 'Julgranshänge i ljus björkplywood, med rött band.' where id = 'ljusa';
update artikel set beskrivning = 'Julgranshänge i mörk MDF, med rött band.' where id = 'morka';
update artikel set beskrivning = 'Runt glasunderlägg i björkplywood. Graverat med byggnaden, dess namn, arkitekt och årtal.' where id = 'coasters-runda';
update artikel set beskrivning = 'Glasunderlägg i björkplywood, utskuret efter byggnadens takprofil. Graverat med namn, arkitekt och årtal.' where id = 'coasters-tak';
update artikel set beskrivning = '3D-printad pepparkaksform i två delar: utstickaren skär ut kakan och stämpeln trycker in motivet.' where id = 'kakformar';
update artikel set beskrivning = '10 paketetiketter med blandade motiv, God Jul-text och snöre.' where id = 'etiketter';
update artikel set beskrivning = 'Flätad stjärna av jute, med snöre att hänga upp den i.' where id = 'julstjarna';
update artikel set beskrivning = 'Röd stjärna i lera med vit elefant och rött band, i cellofanpåse.' where id = 'elefantstjarna';
update artikel set beskrivning = 'Rött sidenband att ha som luciaband eller i håret.' where id = 'band';
