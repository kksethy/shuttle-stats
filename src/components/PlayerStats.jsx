// One player's own numbers for the chosen period: record, form, partners, opponents, games.
import { useState } from 'react';
import { playerStats } from '../lib/stats';
import { usePlayerNames, usePlayers } from '../lib/queries';

const FIRST_GAMES = 5;

const shortDate = (d) => new Date(`${d}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export default function PlayerStats({ matches, playerId, onPick }) {
  const { data: players = [] } = usePlayers();

  return (
    <section className="card stack">
      <h2>Player stats</h2>
      {players.length === 0 && <p className="muted">Add players on the Players tab first.</p>}
      <div className="chips">
        {players.map((p) => (
          <button key={p.id} className={`chip ${p.id === playerId ? 'on' : ''}`} aria-pressed={p.id === playerId}
            onClick={() => onPick(p.id)}>{p.name}</button>
        ))}
      </div>
      {playerId
        ? <Details key={playerId} stats={playerStats(matches, playerId)} />
        : players.length > 0 && <p className="muted">No games in this period. Pick a player, or choose a longer period above.</p>}
    </section>
  );
}

function Details({ stats: s }) {
  const nameOf = usePlayerNames();
  const [showAll, setShowAll] = useState(false);

  if (s.played === 0) return <p className="muted">No games in this period.</p>;

  const diff = s.pointsFor - s.pointsAgainst;
  const games = showAll ? s.games : s.games.slice(0, FIRST_GAMES);

  return (
    <>
      <dl className="tiles">
        <Tile label="Played" value={s.played} />
        <Tile label="Won" value={s.won} tone="pos" />
        <Tile label="Lost" value={s.lost} tone="neg" />
        <Tile label="Win %" value={`${s.winPct}%`} />
      </dl>

      <div>
        <p>
          Last {Math.min(5, s.played)}:{' '}
          {s.games.slice(0, 5).map((g) => (
            <span key={g.id} className={`result ${g.won ? 'w' : 'l'}`}>{g.won ? 'W' : 'L'}</span>
          ))}
          <span className="muted small"> newest first</span>
        </p>
        {s.streak.count > 1 && (
          <p className="muted small">{s.streak.won ? '🔥 Won' : 'Lost'} the last {s.streak.count} in a row</p>
        )}
        <p className="muted small">
          Points: {s.pointsFor} scored, {s.pointsAgainst} conceded ({diff > 0 ? '+' : diff < 0 ? '−' : ''}{Math.abs(diff)})
        </p>
      </div>

      <Records title="By game type" first="Type" rows={[
        { key: 'doubles', name: 'Doubles', ...s.doubles },
        { key: 'singles', name: 'Singles', ...s.singles },
      ].filter((r) => r.played > 0)} />
      <Records title="With each partner" first="Partner"
        rows={s.partners.map((p) => ({ key: p.playerId, name: nameOf(p.playerId), ...p }))} />
      <Records title="Against each opponent" first="Opponent"
        rows={s.opponents.map((o) => ({ key: o.playerId, name: nameOf(o.playerId), ...o }))} />

      <div>
        <h3>Games</h3>
        <ul className="list">
          {games.map((g) => (
            <li key={g.id}>
              <span>
                <span className={`result ${g.won ? 'w' : 'l'}`}>{g.won ? 'W' : 'L'}</span>{' '}
                {g.partners.length > 0 && <>with {g.partners.map(nameOf).join(' & ')} </>}
                vs {g.opponents.map(nameOf).join(' & ')}
                {' '}<span className="muted small nowrap">· {shortDate(g.played_on)}</span>
              </span>
              <strong className="score">{g.mine}–{g.theirs}</strong>
            </li>
          ))}
        </ul>
        {s.games.length > FIRST_GAMES && (
          <button className="link small" onClick={() => setShowAll(!showAll)}>
            {showAll ? 'Show fewer' : `Show all ${s.games.length} games`}
          </button>
        )}
      </div>
    </>
  );
}

function Tile({ label, value, tone = '' }) {
  return (
    <div className="tile">
      <dt className="muted small">{label}</dt>
      <dd className={tone}>{value}</dd>
    </div>
  );
}

function Records({ title, first, rows }) {
  if (rows.length === 0) return null;
  return (
    <div>
      <h3>{title}</h3>
      <table className="table">
        <thead><tr><th className="left">{first}</th><th>P</th><th>W</th><th>L</th><th>Win %</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="left">{r.name}</td>
              <td>{r.played}</td><td>{r.won}</td><td>{r.lost}</td>
              <td><strong>{r.winPct}%</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
