-- Rätt ordning i beskrivningen av kakformarna: man stämplar först och skär ut sedan.
update artikel
  set beskrivning = '3D-printad pepparkaksform i två delar: stämpeln trycker in motivet och utstickaren skär ut kakan.'
  where id = 'kakformar';
