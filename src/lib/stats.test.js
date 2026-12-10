import { describe, expect, it } from 'vitest';
import { balances, checkScore, filterByPeriod, leaderboard, partnerStats, settleUp } from './stats';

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
