import { describe, expect, it } from 'vitest';
import { balances, bestPlayer, checkScore, filterByPeriod, leaderboard, partnerStats, playerStats, settleUp } from './stats';

describe('checkScore', () => {
  it('accepts standard games', () => {
    for (const [a, b] of [[21, 0], [21, 19], [22, 20], [29, 27], [30, 29], [30, 28], [15, 21]]) {
      expect(checkScore(a, b)).toEqual({ ok: true });
    }
  });
  it('rejects ties, blanks and scores over 30', () => {
    expect(checkScore(21, 21).ok).toBe(false);
    expect(checkScore(NaN, 3).ok).toBe(false);
    expect(checkScore(31, 29).ok).toBe(false);
  });
  it('warns on non-standard games but allows them', () => {
    expect(checkScore(21, 20)).toMatchObject({ ok: true, warning: expect.any(String) });
    expect(checkScore(15, 10)).toMatchObject({ ok: true, warning: expect.any(String) });
    expect(checkScore(25, 20)).toMatchObject({ ok: true, warning: expect.any(String) });
  });
});

const doubles = (a, b, sa, sb, played_on = '2026-12-10') => ({
  type: 'doubles', team_a_score: sa, team_b_score: sb, played_on,
  players: [...a.map((id) => ({ player_id: id, team: 'A' })), ...b.map((id) => ({ player_id: id, team: 'B' }))],
});

describe('leaderboard', () => {
  it('counts wins, losses and points', () => {
    const rows = leaderboard([
      doubles(['ravi', 'asha'], ['kiran', 'mohan'], 21, 15),
      doubles(['ravi', 'kiran'], ['asha', 'mohan'], 18, 21),
    ]);
    const byId = Object.fromEntries(rows.map((r) => [r.playerId, r]));
    expect(byId.asha).toMatchObject({ played: 2, won: 2, lost: 0, winPct: 100, pointsFor: 42, pointsAgainst: 33 });
    expect(byId.kiran).toMatchObject({ played: 2, won: 0, lost: 2, winPct: 0 });
    expect(byId.ravi).toMatchObject({ won: 1, lost: 1, winPct: 50 });
    expect(rows[0].playerId).toBe('asha');
    expect(rows.at(-1).playerId).toBe('kiran');
  });
});

describe('bestPlayer', () => {
  const ids = (matches) => bestPlayer(leaderboard(matches)).players.map((r) => r.playerId);
  const game = (a, b, sa, sb) => ({ ...doubles([a], [b], sa, sb), type: 'singles' });

  it('needs at least 2 games', () => {
    expect(bestPlayer([])).toEqual({ minGames: 2, players: [] });
    expect(ids([game('asha', 'ravi', 21, 10)])).toEqual([]);
  });
  it('skips a player with too few games, even at 100%', () => {
    const matches = [
      game('kiran', 'ravi', 21, 10), game('kiran', 'ravi', 21, 10), game('kiran', 'ravi', 21, 10),
      game('kiran', 'ravi', 10, 21), game('asha', 'kiran', 21, 10), game('asha', 'kiran', 21, 10),
    ];
    expect(leaderboard(matches)[0].playerId).toBe('asha');
    expect(bestPlayer(leaderboard(matches)).minGames).toBe(3);
    expect(ids(matches)).toEqual(['kiran']);
  });
  it('shares the title on an exact tie', () => {
    const g = doubles(['asha', 'ravi'], ['kiran', 'mohan'], 21, 15);
    expect(ids([g, g])).toEqual(['asha', 'ravi']);
  });
});

describe('filterByPeriod', () => {
  const ms = [doubles([1, 2], [3, 4], 21, 5, '2026-12-10'), doubles([1, 2], [3, 4], 21, 5, '2026-12-01'),
    doubles([1, 2], [3, 4], 21, 5, '2026-11-30')];
  it('filters by day and month', () => {
    expect(filterByPeriod(ms, 'today', '2026-12-10')).toHaveLength(1);
    expect(filterByPeriod(ms, 'month', '2026-12-10')).toHaveLength(2);
    expect(filterByPeriod(ms, 'all', '2026-12-10')).toHaveLength(3);
  });
});

describe('partnerStats', () => {
  it('tracks pairs regardless of order', () => {
    const pairs = partnerStats([
      doubles(['b', 'a'], ['c', 'd'], 21, 10),
      doubles(['a', 'b'], ['c', 'd'], 10, 21),
    ]);
    const ab = pairs.find((p) => p.players.join() === 'a,b');
    expect(ab).toMatchObject({ played: 2, won: 1, winPct: 50 });
  });
});

describe('playerStats', () => {
  const singles = (a, b, sa, sb, played_on) => ({ ...doubles([a], [b], sa, sb, played_on), type: 'singles' });
  // Deliberately out of date order: the newest game is in the middle.
  const games = [
    doubles(['ravi', 'asha'], ['kiran', 'mohan'], 21, 15, '2026-12-01'),
    singles('kiran', 'ravi', 21, 12, '2026-12-05'),
    doubles(['kiran', 'mohan'], ['ravi', 'asha'], 18, 21, '2026-12-03'),
    doubles(['ravi', 'kiran'], ['asha', 'mohan'], 21, 10, '2026-12-02'),
    singles('asha', 'mohan', 21, 3, '2026-12-06'),
  ];

  it('counts wins, losses and points from either side of the net', () => {
    expect(playerStats(games, 'ravi')).toMatchObject({
      played: 4, won: 3, lost: 1, winPct: 75, pointsFor: 75, pointsAgainst: 64,
      singles: { played: 1, won: 0, lost: 1, winPct: 0 },
      doubles: { played: 3, won: 3, lost: 0, winPct: 100 },
    });
  });

  it('splits results by partner and by opponent', () => {
    const r = playerStats(games, 'ravi');
    expect(r.partners).toEqual([
      { playerId: 'asha', played: 2, won: 2, lost: 0, winPct: 100 },
      { playerId: 'kiran', played: 1, won: 1, lost: 0, winPct: 100 },
    ]);
    expect(r.opponents.find((o) => o.playerId === 'kiran')).toMatchObject({ played: 3, won: 2, lost: 1, winPct: 67 });
  });

  it('lists games newest first and works out the streak', () => {
    const r = playerStats(games, 'ravi');
    expect(r.games.map((g) => g.played_on)).toEqual(['2026-12-05', '2026-12-03', '2026-12-02', '2026-12-01']);
    expect(r.games[0]).toMatchObject({ won: false, mine: 12, theirs: 21, partners: [], opponents: ['kiran'] });
    expect(r.streak).toEqual({ won: false, count: 1 });
    expect(playerStats(games.slice(3, 4), 'ravi').streak).toEqual({ won: true, count: 1 });
  });

  it('agrees with the leaderboard for every player', () => {
    for (const row of leaderboard(games)) {
      const { playerId, ...totals } = row;
      expect(playerStats(games, playerId)).toMatchObject(totals);
    }
  });

  it('handles a player with no games', () => {
    expect(playerStats(games, 'nobody')).toMatchObject({ played: 0, winPct: 0, streak: null, games: [], partners: [] });
  });
});

describe('balances and settleUp', () => {
  it('splits each day among the people who came', () => {
    const map = balances(
      [
        { id: 's1', attendees: ['a', 'b', 'c'], expenses: [{ amount: 600, paid_by: 'a' }, { amount: 300, paid_by: 'b' }] },
        { id: 's2', attendees: ['a', 'd'], expenses: [{ amount: 400, paid_by: 'd' }] },
      ],
      [],
    );
    expect(map.get('a')).toEqual({ paid: 600, share: 500, balance: 100 });
    expect(map.get('b')).toEqual({ paid: 300, share: 300, balance: 0 });
    expect(map.get('c')).toEqual({ paid: 0, share: 300, balance: -300 });
    expect(map.get('d')).toEqual({ paid: 400, share: 200, balance: 200 });

    const transfers = settleUp(map);
    expect(transfers).toEqual([
      { from: 'c', to: 'd', amount: 200 },
      { from: 'c', to: 'a', amount: 100 },
    ]);
  });

  it('counts payments and handles uneven splits to the paisa', () => {
    const map = balances(
      [{ id: 's', attendees: ['a', 'b', 'c'], expenses: [{ amount: 100, paid_by: 'a' }] }],
      [{ from_player: 'b', to_player: 'a', amount: 33.33 }],
    );
    const total = [...map.values()].reduce((s, v) => s + Math.round(v.balance * 100), 0);
    expect(total).toBe(0);
    expect(map.get('b').balance).toBe(0);
    expect(settleUp(map)).toEqual([{ from: 'c', to: 'a', amount: 33.33 }]);
  });

  it('skips a day with no attendance so totals still balance', () => {
    const map = balances([{ id: 's', attendees: [], expenses: [{ amount: 100, paid_by: 'a' }] }], []);
    expect(map.size).toBe(0);
  });
});

describe('bulk costs and players who do not pay', () => {
  const sum = (map) => [...map.values()].reduce((t, b) => t + Math.round(b.balance * 100), 0);

  it('splits a booking among the chosen people', () => {
    const map = balances([], [], { bulkCosts: [{ amount: 18000, paid_by: 'a', split_among: ['a', 'b', 'c'] }] });
    expect(map.get('a')).toEqual({ paid: 18000, share: 6000, balance: 12000 });
    expect(map.get('b').balance).toBe(-6000);
    expect(sum(map)).toBe(0);
  });

  it('leaves exempt players out of day and bulk splits, but credits what they paid', () => {
    const exempt = new Set(['s']);
    const map = balances(
      [{ id: 'd', attendees: ['a', 'b', 's'], expenses: [{ amount: 300, paid_by: 's' }] }],
      [],
      { bulkCosts: [{ amount: 1000, paid_by: 'a', split_among: ['a', 'b', 's'] }], exempt },
    );
    expect(map.get('s')).toEqual({ paid: 300, share: 0, balance: 300 });
    expect(map.get('a').share).toBe(150 + 500);
    expect(map.get('b').share).toBe(150 + 500);
    expect(sum(map)).toBe(0);
  });

  it('skips a cost when everyone on it is exempt', () => {
    const map = balances([], [], { bulkCosts: [{ amount: 500, paid_by: 'a', split_among: ['s'] }], exempt: new Set(['s']) });
    expect(map.size).toBe(0);
  });
});

describe('money', () => {
  it('formats rupees, including negatives', async () => {
    const { money } = await import('./stats');
    expect(money(1450)).toBe('₹1,450');
    expect(money(-170)).toBe('−₹170');
    expect(money(33.5)).toBe('₹33.50');
    expect(money(-4142.5)).toBe('−₹4,142.50');
  });
});
