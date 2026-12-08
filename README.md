# ⚡ Quiz Battle

A live multiplayer quiz game, built with **React + Supabase**.
The host shows questions on a big screen, players answer from their phones,
and the leaderboard updates live.

- **Host** logs in with email, creates quizzes and starts a game with a 6-digit code
- **Players** join with just the code and a nickname (no sign-up, they're anonymous guests)
- Live player list, timer, answer counts, reveal screen, leaderboard and final podium
- Faster correct answers score more points (500 to 1000)

## What it uses from Supabase

| Feature | Where |
| --- | --- |
| **Auth (email)** | Hosts log in |
| **Anonymous sign-ins** | Players join without an account but still get a user id |
| **Postgres** | `quizzes`, `questions`, `games`, `players`, `answers` tables |
| **Row Level Security** | Players can never read the correct answer, or other players' answers |
| **Database functions (RPC)** | `join_game`, `submit_answer`, `host_next`… run on the server, so scores can't be faked |
| **Realtime** | Host and players see changes live: new players, next question, scores |

---

## Setup

### 1. Supabase project
You can use a **new project** (cleanest) or your existing one. The tables don't clash with the notes app.

### 2. Run the SQL
**SQL Editor** → paste everything from `supabase/schema.sql` → **Run**.
It warns about "destructive operations". That's only the `drop ... if exists` lines, so it's safe.

### 2b. Already ran the SQL before? Run the update too
If your project was set up before these updates, run each file in `supabase/migrations/` once, in order:
`002_auto_advance.sql`, then `003_avatars_streaks.sql`.

### 3. Turn on anonymous sign-ins (needed for players)
**Authentication → Sign In / Providers → Allow anonymous sign-ins → ON → Save**

While testing, also turn **off** "Confirm email" (under **Email**) so you can log in as a host right away.

### 4. Add your keys
Create a `.env` file (copy `.env.example`) and paste the values from
**Connect → Framework → React + Vite → .env tab**.

### 5. Run it
```bash
npm install
npm run dev
```
The terminal shows two links:
- **Local:** `http://localhost:5173` → use this on your laptop (host screen)
- **Network:** `http://192.168.x.x:5173` → open this on your **phone** (same Wi-Fi) to join as a player

---

## ✨ AI quiz generator (Claude)

The host types a topic (e.g. "React hooks") and Claude writes the questions.
The Claude API key stays secret on Supabase, inside an **Edge Function**. It never reaches the browser.

```
React app ──► Edge Function "generate-quiz" ──► Claude API
              (checks host login,               (returns questions as JSON)
               saves quiz + questions)
```

### Set it up once
1. **Get a Claude API key:** console.anthropic.com → **API Keys** → **Create Key**. The account needs a few dollars of credit.
2. **Save it in Supabase:** **Edge Functions → Secrets** → add `ANTHROPIC_API_KEY` = your key.
3. **Deploy the function:** **Edge Functions → Deploy a new function → Via Editor**.
   - Name it exactly `generate-quiz`
   - Paste everything from `supabase/functions/generate-quiz/index.ts` → **Deploy**
4. In the function's **Details / Settings**, turn **off** "Verify JWT with legacy secret".
   The function checks the login itself, and the new Supabase keys don't use the legacy secret.

Want better questions? Change `MODEL` at the top of the function to `claude-sonnet-5-5`.

## How to play (test it alone)

1. Open `localhost:5173/host`, sign up and log in.
2. Click **Add sample quiz**, then **▶ Start**. You'll see a 6-digit code.
3. Open an **Incognito window** (or your phone), go to the home page, and enter the code + a nickname.
4. Back on the host screen, click **Start game**. Answer on the player screen.
5. Open a second Incognito window or another browser to add one more player.

---

## How the security works (in simple words)

- **The correct answer is hidden.** Players can't read the `questions` table at all.
  They get the question through `get_question()`, which leaves out the answer until the host reveals it.
- **Scores are calculated on the server.** `submit_answer()` checks the time and the answer itself.
  The browser only sends "I picked option B".
- **One answer per question.** A unique rule in the database blocks a second answer.
- **Only the host controls the game.** `host_next()` and `host_reveal()` check that you're the host.
- **Guests can't create quizzes.** RLS checks the `is_anonymous` flag in the login token.

## Project structure
```
supabase/schema.sql          → tables, RLS policies, game functions, realtime
src/pages/Home.jsx           → join with code + nickname (anonymous sign-in)
src/pages/HostLogin.jsx      → host sign up / log in
src/pages/Dashboard.jsx      → list quizzes, add sample, start a game
src/pages/QuizEditor.jsx     → add / edit / reorder questions
src/pages/HostGame.jsx       → big screen: lobby, question, reveal, podium
src/pages/PlayGame.jsx       → phone screen: answer buttons, result, final rank
src/components/Timer.jsx     → countdown based on server start time
src/components/AiLoader.jsx  → animated loader while Claude writes the quiz
supabase/functions/generate-quiz/index.ts → Edge Function that calls Claude
```

## Deploy
Push to GitHub and import it on Vercel. Add the same two environment variables.
`vercel.json` is already set up so links like `/play/...` work on refresh.
