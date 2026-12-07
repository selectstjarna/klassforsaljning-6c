-- Förenklad utcheckning. Köparen trycker inte längre "Jag har betalat". En lagd beställning håller
-- varorna tills Joel har stämt av Swish: antingen markerar han den betald, eller så släpper han
-- obetalda beställningar som är äldre än en timme med slapp_obetalda(). Inget släpps automatiskt.
-- Statusen anmald används inte längre av sidan men finns kvar och håller varorna som förut.

create or replace function reserverar(p_status text, p_skapad timestamptz) returns boolean
language sql stable as $$
  select p_status in ('ny', 'anmald', 'betald', 'hamtad');
$$;

-- Släpper alla obetalda beställningar som är äldre än p_minuter. Bara admin. Returnerar ordrarna
-- som släpptes, så att adminsidan kan visa dem.
create or replace function slapp_obetalda(p_minuter int default 60) returns setof bestallning
language plpgsql security definer set search_path = public as $$
begin
  if not ar_admin() then raise exception 'Bara admin kan släppa beställningar.'; end if;
  if p_minuter is null or p_minuter < 60 then raise exception 'En beställning hålls minst en timme.'; end if;
  return query
    update bestallning set status = 'avbruten', avbruten = now()
    where status in ('ny', 'anmald') and skapad < now() - make_interval(mins => p_minuter)
    returning *;
end $$;
revoke all on function slapp_obetalda(int) from public, anon;
grant execute on function slapp_obetalda(int) to authenticated;

-- Köparen kan avbryta sin beställning tills den är betald.
create or replace function avbryt_bestallning(p_id uuid) returns bestallning
language plpgsql security definer set search_path = public as $$
declare
  v_b bestallning;
begin
  select * into v_b from bestallning where id = p_id for update;
  if not found then raise exception 'Beställningen finns inte.'; end if;
  if not ar_admin() then
    if v_b.user_id is distinct from auth.uid() then raise exception 'Beställningen finns inte.'; end if;
    if v_b.status not in ('ny', 'anmald', 'avbruten') then
      raise exception 'Betalningen är redan avstämd. Hör av dig till Joel om du vill ändra beställningen.';
    end if;
  end if;
  if v_b.status = 'avbruten' then return v_b; end if;
  update bestallning set status = 'avbruten', avbruten = now() where id = p_id returning * into v_b;
  return v_b;
end $$;
