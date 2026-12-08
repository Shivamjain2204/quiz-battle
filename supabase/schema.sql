-- =====================================================================
-- Quiz Battle — database setup
-- Paste this whole file into: Supabase Dashboard → SQL Editor → Run
-- (It shows a "destructive operations" warning because of the
--  "drop ... if exists" lines. That's expected — click Run query.)
-- =====================================================================


-- =====================================================================
-- 1. TABLES
-- =====================================================================

-- A quiz made by a host
create table if not exists public.quizzes (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null,
  created_at  timestamptz not null default now()
);

-- Questions inside a quiz. correct_index is SECRET — players can never read this table.
create table if not exists public.questions (
  id             uuid primary key default gen_random_uuid(),
  quiz_id        uuid not null references public.quizzes (id) on delete cascade,
  position       int  not null default 0,
  text           text not null,
  options        text[] not null check (array_length(options, 1) between 2 and 4),
  correct_index  int  not null,
  time_limit     int  not null default 20 check (time_limit between 5 and 120),
  check (correct_index >= 0 and correct_index < array_length(options, 1))
);
create index if not exists questions_quiz_id_idx on public.questions (quiz_id, position);

-- One live game session (a quiz being played right now)
create table if not exists public.games (
  id                   uuid primary key default gen_random_uuid(),
  quiz_id              uuid not null references public.quizzes (id) on delete cascade,
  host_id              uuid not null default auth.uid() references auth.users (id) on delete cascade,
  code                 text not null,                      -- 6-digit room code
  status               text not null default 'lobby'
                       check (status in ('lobby', 'question', 'reveal', 'finished')),
  current_index        int  not null default -1,           -- which question is on screen
  question_started_at  timestamptz,                        -- server time, used for the timer + scoring
  created_at           timestamptz not null default now()
);
-- A code only has to be unique among games that are still running
create unique index if not exists games_active_code_idx
  on public.games (code) where status <> 'finished';

-- People who joined a game
create table if not exists public.players (
  id         uuid primary key default gen_random_uuid(),
  game_id    uuid not null references public.games (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nickname   text not null check (char_length(nickname) between 1 and 20),
  avatar     text not null default '🙂',                  -- emoji the player picked
  score      int  not null default 0,
  streak     int  not null default 0,                     -- correct answers in a row
  joined_at  timestamptz not null default now(),
  unique (game_id, user_id)
);
create unique index if not exists players_game_nickname_idx
  on public.players (game_id, lower(nickname));

-- Each player's answer to each question
create table if not exists public.answers (
  id           uuid primary key default gen_random_uuid(),
  game_id      uuid not null references public.games (id) on delete cascade,
  question_id  uuid not null references public.questions (id) on delete cascade,
  player_id    uuid not null references public.players (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  choice       int  not null,
  is_correct   boolean not null,
  points       int  not null default 0,                   -- includes the streak bonus
  bonus        int  not null default 0,                   -- streak bonus part of the points
  answered_at  timestamptz not null default now(),
  unique (player_id, question_id)                          -- one answer per question
);
create index if not exists answers_game_question_idx on public.answers (game_id, question_id);

-- For projects created before avatars/streaks existed (safe to run again)
alter table public.players add column if not exists avatar text not null default '🙂';
alter table public.players add column if not exists streak int  not null default 0;
alter table public.answers add column if not exists bonus  int  not null default 0;


-- =====================================================================
-- 2. HELPER FUNCTIONS (used inside RLS policies)
-- "security definer" = runs with full rights, so policies don't loop
-- into each other. They only ever answer yes/no about the CURRENT user.
-- =====================================================================

-- Is the current user a real (non-guest) account?
create or replace function public.is_real_user()
returns boolean
language sql stable
set search_path = ''
as $$
  select auth.uid() is not null
     and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false;
$$;

create or replace function public.is_game_host(p_game_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.games
    where id = p_game_id and host_id = auth.uid()
  );
$$;

create or replace function public.is_game_player(p_game_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.players
    where game_id = p_game_id and user_id = auth.uid()
  );
$$;


-- =====================================================================
-- 3. ROW LEVEL SECURITY
-- =====================================================================
alter table public.quizzes   enable row level security;
alter table public.questions enable row level security;
alter table public.games     enable row level security;
alter table public.players   enable row level security;
alter table public.answers   enable row level security;

-- QUIZZES: only the owner can see / create / edit / delete.
-- Guests (anonymous players) can't create quizzes.
drop policy if exists "Owners manage their quizzes" on public.quizzes;
create policy "Owners manage their quizzes"
  on public.quizzes for all
  to authenticated
  using      ( owner_id = (select auth.uid()) )
  with check ( owner_id = (select auth.uid()) and (select public.is_real_user()) );

-- QUESTIONS: only the quiz owner. Players NEVER read this table directly,
-- so they can't peek at correct_index. They get questions via get_question().
drop policy if exists "Owners manage their questions" on public.questions;
create policy "Owners manage their questions"
  on public.questions for all
  to authenticated
  using (
    exists (select 1 from public.quizzes q
            where q.id = quiz_id and q.owner_id = (select auth.uid()))
  )
  with check (
    exists (select 1 from public.quizzes q
            where q.id = quiz_id and q.owner_id = (select auth.uid()))
  );

-- GAMES: the host and the players of that game can read it.
-- Changes happen only through the functions below.
drop policy if exists "Host and players can view a game" on public.games;
create policy "Host and players can view a game"
  on public.games for select
  to authenticated
  using ( host_id = (select auth.uid()) or (select public.is_game_player(id)) );

drop policy if exists "Host can delete a game" on public.games;
create policy "Host can delete a game"
  on public.games for delete
  to authenticated
  using ( host_id = (select auth.uid()) );

-- PLAYERS: everyone in the same game can see the player list + scores.
drop policy if exists "Game members can view players" on public.players;
create policy "Game members can view players"
  on public.players for select
  to authenticated
  using ( (select public.is_game_host(game_id)) or (select public.is_game_player(game_id)) );

-- ANSWERS: host sees all answers in their game; a player sees only their own.
drop policy if exists "Host sees all answers, players see their own" on public.answers;
create policy "Host sees all answers, players see their own"
  on public.answers for select
  to authenticated
  using ( user_id = (select auth.uid()) or (select public.is_game_host(game_id)) );


-- =====================================================================
-- 4. GAME FUNCTIONS (called from React with supabase.rpc(...))
-- They run on the server, so nobody can cheat on score or timing.
-- =====================================================================

-- Small helper: the question at position N of a quiz
create or replace function public.question_at(p_quiz_id uuid, p_index int)
returns public.questions
language sql stable security definer
set search_path = ''
as $$
  select * from public.questions
  where quiz_id = p_quiz_id
  order by position, id
  offset p_index limit 1;
$$;

-- HOST: start a new game for one of my quizzes → returns the game row
create or replace function public.create_game(p_quiz_id uuid)
returns public.games
language plpgsql security definer
set search_path = ''
as $$
declare
  v_code text;
  v_game public.games;
begin
  if not public.is_real_user() then
    raise exception 'Please log in as a host first';
  end if;
  if not exists (select 1 from public.quizzes where id = p_quiz_id and owner_id = auth.uid()) then
    raise exception 'Quiz not found';
  end if;
  if not exists (select 1 from public.questions where quiz_id = p_quiz_id) then
    raise exception 'Add at least one question before starting a game';
  end if;

  -- pick a random 6-digit code that no running game is using
  loop
    v_code := lpad(floor(random() * 1000000)::int::text, 6, '0');
    exit when not exists (
      select 1 from public.games where code = v_code and status <> 'finished'
    );
  end loop;

  insert into public.games (quiz_id, host_id, code)
  values (p_quiz_id, auth.uid(), v_code)
  returning * into v_game;

  return v_game;
end;
$$;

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

-- HOST + PLAYERS: the current question, WITHOUT the answer
-- (the answer is only included once the host reveals it)
create or replace function public.get_question(p_game_id uuid)
returns json
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_game  public.games;
  v_q     public.questions;
  v_total int;
begin
  if not (public.is_game_host(p_game_id) or public.is_game_player(p_game_id)) then
    raise exception 'You are not in this game';
  end if;

  select * into v_game from public.games where id = p_game_id;
  if v_game.current_index < 0 then
    return null;
  end if;

  select count(*) into v_total from public.questions where quiz_id = v_game.quiz_id;
  v_q := public.question_at(v_game.quiz_id, v_game.current_index);
  if v_q.id is null then
    return null;
  end if;

  return json_build_object(
    'id',          v_q.id,
    'text',        v_q.text,
    'options',     v_q.options,
    'time_limit',  v_q.time_limit,
    'index',       v_game.current_index,
    'total',       v_total,
    'started_at',  v_game.question_started_at,
    'correct_index',
      case when v_game.status in ('reveal', 'finished') then v_q.correct_index end
  );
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

-- =====================================================================
-- 5. PERMISSIONS
-- Logged-in users (hosts AND guest players) can reach these through the API.
-- RLS above still decides which rows they actually see.
-- =====================================================================
grant select, insert, update, delete on public.quizzes, public.questions to authenticated;
grant select, delete on public.games to authenticated;
grant select on public.players, public.answers to authenticated;

revoke execute on function
  public.is_real_user(), public.is_game_host(uuid), public.is_game_player(uuid),
  public.question_at(uuid, int), public.reset_missed_streaks(uuid),
  public.create_game(uuid), public.join_game(text, text, text),
  public.get_question(uuid), public.submit_answer(uuid, int),
  public.host_next(uuid, int), public.host_reveal(uuid)
from public, anon;

grant execute on function
  public.is_real_user(), public.is_game_host(uuid), public.is_game_player(uuid),
  public.create_game(uuid), public.join_game(text, text, text),
  public.get_question(uuid), public.submit_answer(uuid, int),
  public.host_next(uuid, int), public.host_reveal(uuid)
to authenticated;


-- =====================================================================
-- 6. REALTIME
-- Send live changes of these tables to the browser.
-- (Realtime also respects RLS — you only get rows you're allowed to see.)
-- =====================================================================
do $$
declare
  t text;
begin
  foreach t in array array['games', 'players', 'answers'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;
