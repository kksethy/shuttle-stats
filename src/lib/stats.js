// Pure functions: no React, no database. Easy to test (see stats.test.js).

/**
 * Checks a badminton game score against the standard rules:
 * first to 21, must win by 2, and 30 wins outright (30–29).
 * Returns { ok, error, warning }. A warning means the score is possible
 * (e.g. a shorter game to 15) but not a standard game to 21.
 */
export function checkScore(a, b) {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) {
    return { ok: false, error: 'Enter both scores.' };
  }
  if (a === b) return { ok: false, error: 'A game cannot end in a tie.' };
  if (a > 30 || b > 30) return { ok: false, error: 'A game ends at 30 at most.' };

  const win = Math.max(a, b);
  const lose = Math.min(a, b);
  const standard =
    (win === 21 && lose <= 19) ||
    (win > 21 && win < 30 && win - lose === 2) ||
    (win === 30 && (lose === 28 || lose === 29));

  return standard
    ? { ok: true }
    : { ok: true, warning: `${win}–${lose} is not a standard game to 21. Save anyway?` };
}

/** Which team won a match: 'A' or 'B'. */
export const winnerOf = (m) => (m.team_a_score > m.team_b_score ? 'A' : 'B');

/** Keeps the matches whose day falls in the period. Dates are 'YYYY-MM-DD'. */
export function filterByPeriod(matches, period, today) {
  if (period === 'today') return matches.filter((m) => m.played_on === today);
  if (period === 'month') return matches.filter((m) => m.played_on.slice(0, 7) === today.slice(0, 7));
  return matches;
}

/**
 * Wins and losses per player.
 * matches: [{ team_a_score, team_b_score, players: [{ player_id, team }] }]
 * Returns rows sorted best first.
 */
export function leaderboard(matches) {
  const rows = new Map();
  const row = (id) => {
    if (!rows.has(id)) rows.set(id, { playerId: id, played: 0, won: 0, lost: 0, pointsFor: 0, pointsAgainst: 0 });
    return rows.get(id);
  };

  for (const m of matches) {
    const winner = winnerOf(m);
    for (const p of m.players) {
      const r = row(p.player_id);
      const mine = p.team === 'A' ? m.team_a_score : m.team_b_score;
      const theirs = p.team === 'A' ? m.team_b_score : m.team_a_score;
      r.played += 1;
      r.pointsFor += mine;
      r.pointsAgainst += theirs;
      if (p.team === winner) r.won += 1;
      else r.lost += 1;
    }
  }

  return [...rows.values()]
    .map((r) => ({ ...r, winPct: r.played ? Math.round((r.won / r.played) * 100) : 0 }))
    .sort((x, y) =>
      y.winPct - x.winPct ||
      y.won - x.won ||
      (y.pointsFor - y.pointsAgainst) - (x.pointsFor - x.pointsAgainst));
}

/**
 * The best player, from leaderboard rows. To qualify they need at least 2 games and at
 * least half as many as whoever played most, so one lucky win can't beat a regular.
 * players is empty if nobody qualifies, and has several ids only on an exact tie.
 */
export function bestPlayer(rows) {
  const minGames = Math.max(2, Math.ceil(Math.max(0, ...rows.map((r) => r.played)) / 2));
  const [top, ...rest] = rows.filter((r) => r.played >= minGames && r.won > 0);
  const diff = (r) => r.pointsFor - r.pointsAgainst;
  const ties = (r) => r.winPct === top.winPct && r.won === top.won && diff(r) === diff(top);
  return { minGames, players: top ? [top, ...rest.filter(ties)] : [] };
}

/** Doubles partnerships: how often each pair played together and won. */
export function partnerStats(matches) {
  const pairs = new Map();
  for (const m of matches) {
    if (m.type !== 'doubles') continue;
    const winner = winnerOf(m);
    for (const team of ['A', 'B']) {
      const ids = m.players.filter((p) => p.team === team).map((p) => p.player_id).sort();
      if (ids.length !== 2) continue;
      const key = ids.join('|');
      if (!pairs.has(key)) pairs.set(key, { players: ids, played: 0, won: 0 });
      const pair = pairs.get(key);
      pair.played += 1;
      if (team === winner) pair.won += 1;
    }
  }
  return [...pairs.values()]
    .map((p) => ({ ...p, winPct: Math.round((p.won / p.played) * 100) }))
    .sort((x, y) => y.winPct - x.winPct || y.played - x.played);
}

/**
 * Everything about one player, from the given matches.
 * Scores in `games` are from the player's side: `mine` is their team's score.
 * partners:  who they teamed up with (doubles), most games first.
 * opponents: who they played against, most games first. won = games this player won.
 * streak:    { won: true, count: 3 } means they won their last 3 games; null with no games.
 */
export function playerStats(matches, playerId) {
  const tally = () => ({ played: 0, won: 0, lost: 0 });
  const count = (t, won) => {
    t.played += 1;
    if (won) t.won += 1;
    else t.lost += 1;
  };
  const withPct = (t) => ({ ...t, winPct: t.played ? Math.round((t.won / t.played) * 100) : 0 });

  const total = tally();
  const byType = { singles: tally(), doubles: tally() };
  const partners = new Map();
  const opponents = new Map();
  const games = [];
  let pointsFor = 0;
  let pointsAgainst = 0;

  for (const m of matches) {
    const me = m.players.find((p) => p.player_id === playerId);
    if (!me) continue;
    const won = winnerOf(m) === me.team;
    const mine = me.team === 'A' ? m.team_a_score : m.team_b_score;
    const theirs = me.team === 'A' ? m.team_b_score : m.team_a_score;
    pointsFor += mine;
    pointsAgainst += theirs;
    count(total, won);
    count(byType[m.type], won);

    const game = { id: m.id, played_on: m.played_on, created_at: m.created_at ?? '', type: m.type, won, mine, theirs, partners: [], opponents: [] };
    for (const p of m.players) {
      if (p.player_id === playerId) continue;
      const together = p.team === me.team;
      (together ? game.partners : game.opponents).push(p.player_id);
      const map = together ? partners : opponents;
      if (!map.has(p.player_id)) map.set(p.player_id, tally());
      count(map.get(p.player_id), won);
    }
    games.push(game);
  }

  // Newest first: by day, then by when the game was entered.
  games.sort((a, b) => b.played_on.localeCompare(a.played_on) || b.created_at.localeCompare(a.created_at));

  let streak = null;
  if (games.length) {
    const end = games.findIndex((g) => g.won !== games[0].won);
    streak = { won: games[0].won, count: end === -1 ? games.length : end };
  }

  const list = (map) => [...map.entries()]
    .map(([id, t]) => ({ playerId: id, ...withPct(t) }))
    .sort((x, y) => y.played - x.played || y.winPct - x.winPct);

  return {
    ...withPct(total),
    pointsFor,
    pointsAgainst,
    singles: withPct(byType.singles),
    doubles: withPct(byType.doubles),
    partners: list(partners),
    opponents: list(opponents),
    streak,
    games,
  };
}

const toCents = (n) => Math.round(Number(n) * 100);

/** Splits whole paise equally; the first few people absorb the leftover paisa. */
function split(totalCents, people, add) {
  const base = Math.floor(totalCents / people.length);
  let extra = totalCents - base * people.length;
  for (const id of people) {
    add(id, base + (extra > 0 ? 1 : 0));
    if (extra > 0) extra -= 1;
  }
}

/** The people who share a cost: everyone listed except those who don't pay. */
export const payersOf = (ids, exempt = new Set()) => [...new Set(ids)].filter((id) => !exempt.has(id)).sort();

/**
 * What each player has paid, what their share is, and where they stand.
 *
 * - Day costs are split equally among the people who came that day.
 * - Bulk costs (a 3-month court booking, a box of shuttles) are split equally
 *   among the people chosen for that cost (split_among).
 * - Players in `exempt` never get a share; the others cover it. They still
 *   get credit for anything they paid themselves.
 * A cost with nobody to split it among is left out, so the totals always balance
 * (the screens warn about this).
 *
 * sessions:  [{ id, attendees: [playerId], expenses: [{ amount, paid_by }] }]
 * payments:  [{ from_player, to_player, amount }]
 * bulkCosts: [{ amount, paid_by, split_among: [playerId] }]
 * exempt:    Set of player ids who don't pay
 * Returns Map(playerId → { paid, share, balance }) in rupees.
 * balance > 0: the group owes them. balance < 0: they owe the group.
 */
export function balances(sessions, payments, { bulkCosts = [], exempt = new Set() } = {}) {
  const cents = new Map();
  const entry = (id) => {
    if (!cents.has(id)) cents.set(id, { paid: 0, share: 0, sent: 0, received: 0 });
    return cents.get(id);
  };
  const addShare = (id, c) => { entry(id).share += c; };

  for (const s of sessions) {
    const people = payersOf(s.attendees, exempt);
    if (!people.length) continue;
    const total = s.expenses.reduce((sum, e) => sum + toCents(e.amount), 0);
    for (const e of s.expenses) entry(e.paid_by).paid += toCents(e.amount);
    split(total, people, addShare);
  }

  for (const b of bulkCosts) {
    const people = payersOf(b.split_among, exempt);
    if (!people.length) continue;
    entry(b.paid_by).paid += toCents(b.amount);
    split(toCents(b.amount), people, addShare);
  }

  for (const p of payments) {
    entry(p.from_player).sent += toCents(p.amount);
    entry(p.to_player).received += toCents(p.amount);
  }

  const result = new Map();
  for (const [id, c] of cents) {
    result.set(id, {
      paid: c.paid / 100,
      share: c.share / 100,
      balance: (c.paid - c.share + c.sent - c.received) / 100,
    });
  }
  return result;
}

/**
 * The fewest payments that bring everyone to zero.
 * Takes the balances() result and returns [{ from, to, amount }].
 */
export function settleUp(balanceMap) {
  const owes = [];
  const owed = [];
  for (const [id, { balance }] of balanceMap) {
    const c = toCents(balance);
    if (c < 0) owes.push({ id, c: -c });
    else if (c > 0) owed.push({ id, c });
  }
  owes.sort((a, b) => b.c - a.c);
  owed.sort((a, b) => b.c - a.c);

  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < owes.length && j < owed.length) {
    const amount = Math.min(owes[i].c, owed[j].c);
    transfers.push({ from: owes[i].id, to: owed[j].id, amount: amount / 100 });
    owes[i].c -= amount;
    owed[j].c -= amount;
    if (owes[i].c === 0) i += 1;
    if (owed[j].c === 0) j += 1;
  }
  return transfers;
}

/** Today's date as 'YYYY-MM-DD' in the phone's own time zone. */
export function localDate(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** ₹1,234.50 style money. */
export const money = (n) =>
  (Number(n) < 0 ? '−₹' : '₹') +
  Math.abs(Number(n)).toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(Math.round(Math.abs(Number(n)) * 100) / 100) ? 0 : 2,
    maximumFractionDigits: 2,
  });
