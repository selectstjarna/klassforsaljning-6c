-- Nya priser 8 december 2026: luciaband/hårband 15 kr, stjärnhänge med elefant 45 kr.
insert into prisniva (prisgrupp, antal, pris_ore) values ('band', 1, 1500), ('elefant', 1, 4500)
on conflict (prisgrupp, antal) do update set pris_ore = excluded.pris_ore;
