# 🏸 Shuttle Stats

A phone-friendly web app for our badminton group: record who came, the games and scores, see daily and monthly stats, and split the court and shuttle costs.

Everyone opens the same link and sees the same data. Scores entered on one phone appear on the others right away.

## What it does

| Tab | What's on it |
|---|---|
| **Today** | Mark who came · add costs (court, shuttles) and who paid · add a singles or doubles game with the score · the day's games. Pick another date to fix a past day. |
| **Stats** | Leaderboard for today, this month or all time (played, won, lost, win %, points +/−) · best player · best doubles pairs |
| **Money** | Each person's paid / share / balance · the fewest payments to settle up, with a "Mark paid" button · record and delete payments |
| **Players** | Add players · admins rename players and manage the admin list |

### Player stats

The Stats tab shows the leaderboard, best pairs and one player's own numbers: played, won,
lost, win %, last 5 results, streak, points, and their record by game type, partner and
opponent, plus their games. Tap a name to switch player. Everything follows the period
chosen at the top (today, this month, all time). The page opens on all time.

**Best player** is the highest win % among players with at least 2 games and at least half as
many as whoever played most, so one lucky win doesn't take the title. Ties on win % go to
more wins, then to points +/−.

### Dark and bright mode

The ☀️ / 🌙 button at the top switches between dark and bright. The choice is remembered on
that phone only. Until someone taps it, the app follows the phone's own setting.

### Bookings, shuttle boxes and who pays

- **Day costs** (Today tab) are split among the people marked present that day.
- **Bookings & bulk buys** (Money tab) are for things paid once for many days, such as a
  3–6 month court booking or a box of shuttles. Each one is split equally among the
  players ticked when it is added (everyone who pays, by default). Court bookings can
  record the period they cover.
- **Exclude from costs** (Players tab, admins only) leaves a player out of every split,
  for example someone who isn't working right now. They still play and keep their stats,
  and still get back anything they paid themselves. It applies to all costs, past ones
  included, so the others cover their share.

### Admins and end-of-day review

Whoever is free enters the games, costs and attendance. At the end of the day an **admin** checks it:

1. The **Today** tab shows admins a **To review** list of days that haven't been checked yet.
2. On a day, the admin fixes anything wrong: edit a game (✎) to change players or scores, delete a wrong game or cost, fix attendance. Each game shows who added it and who last edited it.
3. The admin taps **✓ Mark reviewed**. The day is now **locked**: everyone can still see it, but only admins can change it. **Reopen** unlocks it.

Until a day is reviewed, anyone signed in can fix their own mistakes on it. Admins can also rename players and delete payments, and add or remove other admins (Players tab → Admins).

These rules are enforced by the database (`supabase/schema.sql`), not just hidden in the app, so they hold even if someone calls the API directly.

Rules it follows:

- **Costs** for a day are split equally among the people marked as present that day. A day with costs but nobody marked present is left out of the split until attendance is filled in (the app warns about it).
- **Scores** are checked against standard badminton rules: first to 21, win by 2, 30–29 at most. A score outside those rules (a short game to 15, say) asks for confirmation instead of being blocked. Ties are refused.

## Tech stack

- **React 19 + Vite**: the app
- **TanStack Query**: loading, caching and refreshing data (`useQuery`, `useMutation`, an optimistic update for attendance)
- **Supabase**: Postgres database, email sign-in links, Realtime for live updates
- **Vitest**: tests for the scoring, stats and money logic (`src/lib/stats.test.js`)

## Try it without a database (demo mode)

```bash
npm install
npm run dev
```

With no `.env.local`, the app runs in **demo mode**: it starts with sample players and games, and saves changes only in that browser. "Try as a regular player / an admin" in the banner switches roles, and "Reset" in the top bar starts over.

## Set it up for the group

### 1. Create the database

1. Open your project at [supabase.com](https://supabase.com) (the free plan is plenty).
2. Go to **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
   It creates the tables, the functions that save and edit games, the access rules, and turns on live updates. It's safe to run again (it adds what's missing and resets the access rules), and keeps your data.
3. Make yourself the first admin. In a new query, with the email you'll sign in with:
   ```sql
   insert into public.admins (email) values ('you@example.com');
   ```
   After that, admins add other admins from the app (Players tab → Admins).

### 2. Turn on email sign-in

1. **Authentication → Sign In / Providers → Email**: make sure it's enabled.
2. **Authentication → URL Configuration**: set **Site URL** to where the app lives (e.g. `https://shuttle-stats.vercel.app`), and add `http://localhost:5173` under **Redirect URLs** for development.

Only signed-in people can read or write data. Anyone who has the link can sign up with their email; to keep it to the group, turn off **Allow new users to sign up** after everyone has signed in once.

### 3. Connect the app

```bash
cp .env.example .env.local
```

Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from **Project Settings → API Keys**, then run `npm run dev`.

### 4. Put it online

1. Push this repo to GitHub.
2. On [vercel.com](https://vercel.com): **Add New → Project**, import the repo, add the same two environment variables, and deploy.
3. Put the Vercel URL into Supabase's **Site URL** (step 2).
4. Share the link. On a phone, use **Share → Add to Home Screen** (iPhone) or **⋮ → Add to Home screen** (Android) so it opens like an app.

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Start the app at http://localhost:5173 |
| `npm test` | Run the logic tests |
| `npm run lint` | Check the code |
| `npm run build` | Build for production into `dist/` |

## Project layout

```
supabase/schema.sql        tables, record_match function, security rules, realtime
src/lib/api.js             every database call (Supabase, or the demo store)
src/lib/demoStore.js       demo mode: the same calls, saved in localStorage
src/lib/queries.js         TanStack Query hooks, optimistic attendance, realtime
src/lib/stats.js           score rules, leaderboard, pairs, balances, settle-up
src/components/            the screens
```
