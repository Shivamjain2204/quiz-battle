-- =====================================================================
-- Update 3: avatars, answer streaks + bonus points
-- Run this ONCE in Supabase → SQL Editor → Run.
-- (Only needed if you already ran schema.sql before. New setups can just run schema.sql.)
-- =====================================================================

alter table public.players add column if not exists avatar text not null default '🙂';
alter table public.players add column if not exists streak int  not null default 0;
alter table public.answers add column if not exists bonus  int  not null default 0;

-- PLAYER: join with a code + nickname + avatar → returns { game_id, player_id }
drop function if exists public.join_game(text, text);
create or replace function public.join_game(p_code text, p_nickname text, p_avatar text default null)
returns json
language plpgsql security definer
set search_path = ''
as $$
declare
  v_game    public.games;
  v_player  public.players;
  v_name    text := trim(p_nickname);
  v_avatars text[] := array['🦊','🐼','🐯','🦁','🐸','🐵','🐙','🦄','🐧','🐨','🐻','🐰','🦉','🐲','🤖','👻'];
  v_avatar  text := p_avatar;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 20 then
    raise exception 'Nickname must be 1 to 20 characters';
  end if;
  -- Only allow avatars from our list; otherwise pick a random one
  if v_avatar is null or not (v_avatar = any(v_avatars)) then
    v_avatar := v_avatars[1 + floor(random() * array_length(v_avatars, 1))::int];
  end if;

  select * into v_game from public.games
  where code = trim(p_code) and status <> 'finished'
  order by created_at desc
  limit 1;

  if not found then
    raise exception 'Game not found. Check the code.';
  end if;

  -- Already joined (e.g. page refresh)? Just return the same player.
  select * into v_player from public.players
  where game_id = v_game.id and user_id = auth.uid();
  if found then
    return json_build_object('game_id', v_game.id, 'player_id', v_player.id);
  end if;

  if v_game.status <> 'lobby' then
    raise exception 'This game has already started';
  end if;
  if exists (select 1 from public.players
             where game_id = v_game.id and lower(nickname) = lower(v_name)) then
    raise exception 'That nickname is taken in this game';
  end if;

  insert into public.players (game_id, user_id, nickname, avatar)
  values (v_game.id, auth.uid(), v_name, v_avatar)
  returning * into v_player;

  return json_build_object('game_id', v_game.id, 'player_id', v_player.id);
end;
$$;

-- PLAYER: answer the current question. Score is worked out here, on the server:
-- correct = 500 to 1000 points (faster = more), wrong = 0.
-- STREAK BONUS: from the 3rd correct answer in a row → +100, then +200, then +300 (max).
create or replace function public.submit_answer(p_game_id uuid, p_choice int)
returns json
language plpgsql security definer
set search_path = ''
as $$
declare
  v_game     public.games;
  v_player   public.players;
  v_q        public.questions;
  v_elapsed  numeric;
  v_correct  boolean;
  v_points   int;
  v_streak   int;
  v_bonus    int;
begin
  select * into v_game from public.games where id = p_game_id;
  if not found or v_game.status <> 'question' then
    raise exception 'Answers are closed right now';
  end if;

  select * into v_player from public.players
  where game_id = p_game_id and user_id = auth.uid();
  if not found then
    raise exception 'You are not in this game';
  end if;

  v_q := public.question_at(v_game.quiz_id, v_game.current_index);
  if p_choice < 0 or p_choice >= array_length(v_q.options, 1) then
    raise exception 'Invalid choice';
  end if;

  v_elapsed := extract(epoch from (now() - v_game.question_started_at));
  if v_elapsed > v_q.time_limit + 2 then          -- 2 seconds grace for slow networks
    raise exception 'Time is up';
  end if;

  v_correct := (p_choice = v_q.correct_index);
  v_points  := case
                 when v_correct then
                   greatest(500, round(1000 - 500 * least(v_elapsed, v_q.time_limit) / v_q.time_limit))::int
                 else 0
               end;

  -- Streak: +1 if correct, back to 0 if wrong
  v_streak := case when v_correct then v_player.streak + 1 else 0 end;
  v_bonus  := case when v_streak >= 3 then 100 * least(v_streak - 2, 3) else 0 end;

  insert into public.answers (game_id, question_id, player_id, user_id, choice, is_correct, points, bonus)
  values (p_game_id, v_q.id, v_player.id, auth.uid(), p_choice, v_correct, v_points + v_bonus, v_bonus)
  on conflict (player_id, question_id) do nothing;

  if found then
    update public.players
    set score  = score + v_points + v_bonus,
        streak = v_streak
    where id = v_player.id;
    return json_build_object('accepted', true);
  end if;

  return json_build_object('accepted', false);   -- already answered
end;
$$;

-- Players who didn't answer the current question lose their streak
create or replace function public.reset_missed_streaks(p_game_id uuid)
returns void
language sql security definer
set search_path = ''
as $$
  update public.players p
  set streak = 0
  where p.game_id = p_game_id
    and p.streak <> 0
    and not exists (
      select 1 from public.answers a
      join public.games g on g.id = p_game_id
      where a.player_id = p.id
        and a.question_id = (public.question_at(g.quiz_id, g.current_index)).id
    );
$$;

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

  -- Leaving a question directly (no reveal step)? Missed answers break the streak.
  if v_game.status = 'question' then
    perform public.reset_missed_streaks(p_game_id);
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

-- HOST: stop answers and show the correct one
create or replace function public.host_reveal(p_game_id uuid)
returns public.games
language plpgsql security definer
set search_path = ''
as $$
declare
  v_game public.games;
begin
  update public.games set status = 'reveal'
  where id = p_game_id and host_id = auth.uid() and status = 'question'
  returning * into v_game;

  if found then
    perform public.reset_missed_streaks(p_game_id);   -- no answer = streak lost
  else
    select * into v_game from public.games where id = p_game_id and host_id = auth.uid();
  end if;
  return v_game;
end;
$$;

revoke execute on function public.join_game(text, text, text), public.reset_missed_streaks(uuid) from public, anon;
revoke execute on function public.reset_missed_streaks(uuid) from authenticated;
grant execute on function public.join_game(text, text, text) to authenticated;
revoke execute on function public.host_next(uuid, int) from public, anon;
grant execute on function public.host_next(uuid, int) to authenticated;

-- Ask the API to reload its list of functions right away
notify pgrst, 'reload schema';
