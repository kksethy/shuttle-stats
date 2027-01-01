import { useRef, useState } from 'react';
import { bestPlayer, filterByPeriod, leaderboard, localDate, partnerStats } from '../lib/stats';
import { useMatches, usePlayerNames } from '../lib/queries';
import PlayerStats from './PlayerStats';

const PERIODS = [
  { id: 'today', label: 'Today' },
  { id: 'month', label: 'This month' },
  { id: 'all', label: 'All time' },
];

export default function StatsTab() {
  const [period, setPeriod] = useState('month');
  const { data: matches = [], isLoading, error } = useMatches();
  const nameOf = usePlayerNames();
  const [picked, setPicked] = useState(null); // player id shown in the individual stats card
  const playerCard = useRef(null);

  if (isLoading) return <p className="muted">Loading…</p>;
  if (error) return <p className="error">{error.message}</p>;

  const games = filterByPeriod(matches, period, localDate());
  const rows = leaderboard(games);
  const best = bestPlayer(rows);
  const pairs = partnerStats(games).filter((p) => p.played >= 2).slice(0, 5);

  // Until someone is picked, show the player at the top of the leaderboard.
  const shown = picked ?? rows[0]?.playerId ?? null;

  function openPlayer(playerId) {
    setPicked(playerId);
    playerCard.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="stack">
      <div className="segmented" role="radiogroup" aria-label="Period">
        {PERIODS.map((p) => (
          <button key={p.id} role="radio" aria-checked={period === p.id}
            className={period === p.id ? 'on' : ''} onClick={() => setPeriod(p.id)}>{p.label}</button>
        ))}
      </div>

      <section className="card">
        <h2>Leaderboard <span className="muted">({games.length} games)</span></h2>
        {rows.length === 0 ? <p className="muted">No games in this period.</p> : (
          <table className="table">
            <thead>
              <tr><th>#</th><th className="left">Player</th><th>P</th><th>W</th><th>L</th><th>Win %</th><th>+/−</th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const diff = r.pointsFor - r.pointsAgainst;
                return (
                  <tr key={r.playerId}>
                    <td>{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</td>
                    <td className="left">
                      <button className="link" onClick={() => openPlayer(r.playerId)}>{nameOf(r.playerId)}</button>
                    </td>
                    <td>{r.played}</td><td>{r.won}</td><td>{r.lost}</td>
                    <td><strong>{r.winPct}%</strong></td>
                    <td className={diff > 0 ? 'pos' : diff < 0 ? 'neg' : ''}>{diff > 0 ? '+' : ''}{diff}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="muted small">P played · W won · L lost · +/− points scored minus conceded · tap a name for their stats</p>
      </section>

      <div ref={playerCard} className="scroll-target">
        <PlayerStats matches={games} playerId={shown} onPick={setPicked} />
      </div>

      <section className="card">
        <h2>{best.players.length > 1 ? 'Best players (tied)' : 'Best player'}</h2>
        {best.players.length === 0 ? (
          <p className="muted">Shows up once a winning player has {best.minGames}+ games in this period.</p>
        ) : (
          <>
            <ul className="list">
              {best.players.map((r) => (
                <li key={r.playerId}>
                  <span>🏆 <button className="link" onClick={() => openPlayer(r.playerId)}>{nameOf(r.playerId)}</button></span>
                  <span><strong>{r.winPct}%</strong> <span className="muted">({r.won}/{r.played})</span></span>
                </li>
              ))}
            </ul>
            <p className="muted small">Highest win % among players with {best.minGames}+ games in this period.</p>
          </>
        )}
      </section>

      <section className="card">
        <h2>Best pairs</h2>
        {pairs.length === 0 ? <p className="muted">Pairs show up after playing 2+ doubles games together.</p> : (
          <ul className="list">
            {pairs.map((p) => (
              <li key={p.players.join()}>
                <span>{p.players.map(nameOf).join(' & ')}</span>
                <span><strong>{p.winPct}%</strong> <span className="muted">({p.won}/{p.played})</span></span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
