-- =====================================================================
-- Update 2: automatic game flow
-- Run this ONCE in Supabase → SQL Editor → Run.
-- (Only needed if you already ran schema.sql before. New setups can just run schema.sql.)
-- =====================================================================
-- HOST: go to the next question (or finish the game after the last one).
-- p_from_index = "the question I think we're on". If the game has already moved
-- past it (auto-timer and a button click at the same moment), nothing happens,
-- so a question can never be skipped by accident.
drop function if exists public.host_next(uuid);
create or replace function public.host_next(p_game_id uuid, p_from_index int default null)
returns public.games
language plpgsql security definer
set search_path = ''
as $$
declare
  v_game  public.games;
  v_total int;
begin
  -- "for update" locks the row, so two calls at once run one after the other
  select * into v_game from public.games
  where id = p_game_id and host_id = auth.uid()
  for update;
  if not found then
    raise exception 'Only the host can do this';
  end if;

  if v_game.status = 'finished' then
    return v_game;
  end if;
  if p_from_index is not null and v_game.current_index <> p_from_index then
    return v_game;   -- already moved on, do nothing
  end if;

  select count(*) into v_total from public.questions where quiz_id = v_game.quiz_id;

  if v_game.current_index + 1 >= v_total then
    update public.games set status = 'finished'
    where id = p_game_id
    returning * into v_game;
  else
    update public.games
    set status = 'question',
        current_index = current_index + 1,
        question_started_at = now()
    where id = p_game_id
    returning * into v_game;
  end if;

  return v_game;
end;
$$;

revoke execute on function public.host_next(uuid, int) from public, anon;
grant execute on function public.host_next(uuid, int) to authenticated;

-- Ask the API to reload its list of functions right away
notify pgrst, 'reload schema';
