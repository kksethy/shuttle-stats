import { useState } from 'react';
import { api } from '../lib/api';
import { checkScore } from '../lib/stats';
import { usePlayers, useSave } from '../lib/queries';

// Tap a player once for Team A, again for Team B, a third time to clear.
const NEXT = { undefined: 'A', A: 'B', B: undefined };

/**
 * Adds a game, or with `match` given, edits that game (onDone closes the editor).
 */
export default function AddMatchForm({ day, attendees = [], match, onDone }) {
  const editing = Boolean(match);
  const { data: players = [] } = usePlayers();
  const [type, setType] = useState(match?.type ?? 'doubles');
  const [teams, setTeams] = useState( // playerId → 'A' | 'B'
    () => Object.fromEntries((match?.players ?? []).map((p) => [p.player_id, p.team])));
  const [scoreA, setScoreA] = useState(match ? String(match.team_a_score) : '');
  const [scoreB, setScoreB] = useState(match ? String(match.team_b_score) : '');
  const [showAll, setShowAll] = useState(editing);
  const [error, setError] = useState(null);

  const size = type === 'singles' ? 1 : 2;
  const teamA = Object.keys(teams).filter((id) => teams[id] === 'A');
  const teamB = Object.keys(teams).filter((id) => teams[id] === 'B');
  // Only today's players by default, so the list stays short.
  const pool = showAll || attendees.length === 0 ? players : players.filter((p) => attendees.includes(p.id));

  const save = useSave(async () => {
    const scores = { type, teamA, teamB, scoreA: Number(scoreA), scoreB: Number(scoreB) };
    if (editing) {
      await api.updateMatch({ matchId: match.id, ...scores });
    } else {
      const sessionId = await api.ensureSession(day);
      await api.recordMatch({ sessionId, ...scores });
    }
  }, ['matches', 'sessions'], {
    onSuccess: () => {
      if (editing) onDone();
      else { setTeams({}); setScoreA(''); setScoreB(''); }
    },
  });

  function tap(playerId) {
    setError(null);
    setTeams((t) => {
      const count = (team) => Object.values(t).filter((v) => v === team).length;
      let next = NEXT[t[playerId]];
      // Skip a team that is already full.
      if (next === 'A' && count('A') >= size) next = count('B') >= size ? undefined : 'B';
      else if (next === 'B' && count('B') >= size) next = undefined;
      const copy = { ...t };
      if (next) copy[playerId] = next;
      else delete copy[playerId];
      return copy;
    });
  }

  function changeType(newType) {
    setType(newType);
    setTeams({});
    setError(null);
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (teamA.length !== size || teamB.length !== size) {
      setError(`Pick ${size} player${size > 1 ? 's' : ''} for each team.`);
      return;
    }
    const result = checkScore(scoreA === '' ? NaN : Number(scoreA), scoreB === '' ? NaN : Number(scoreB));
    if (!result.ok) { setError(result.error); return; }
    if (result.warning && !confirm(result.warning)) return;
    setError(null);
    save.mutate();
  }

  const label = (ids, team) => ids.map((id) => players.find((p) => p.id === id)?.name).join(' & ') || `Team ${team}`;

  return (
    <section className={editing ? 'edit-game' : 'card'}>
      <h2>{editing ? 'Edit game' : 'Add a game'}</h2>
      <form onSubmit={handleSubmit} className="stack">
        <div className="segmented" role="radiogroup" aria-label="Game type">
          {['doubles', 'singles'].map((t) => (
            <button type="button" key={t} role="radio" aria-checked={type === t}
              className={type === t ? 'on' : ''} onClick={() => changeType(t)}>
              {t === 'doubles' ? 'Doubles' : 'Singles'}
            </button>
          ))}
        </div>

        <p className="muted small">Tap once for Team A, twice for Team B.</p>
        <div className="chips">
          {pool.map((p) => (
            <button type="button" key={p.id} onClick={() => tap(p.id)}
              className={`chip ${teams[p.id] ? `team-${teams[p.id]}` : ''}`}>
              {teams[p.id] ? `${teams[p.id]} · ` : ''}{p.name}
            </button>
          ))}
        </div>
        {attendees.length > 0 && players.length > attendees.length && (
          <button type="button" className="link small" onClick={() => setShowAll((s) => !s)}>
            {showAll ? 'Only show who came' : 'Show everyone'}
          </button>
        )}

        <div className="score-row">
          <label className="team team-A">
            <span>{label(teamA, 'A')}</span>
            <input type="number" inputMode="numeric" min="0" max="30" value={scoreA}
              onChange={(e) => setScoreA(e.target.value)} aria-label="Team A score" placeholder="0" />
          </label>
          <span className="vs">vs</span>
          <label className="team team-B">
            <span>{label(teamB, 'B')}</span>
            <input type="number" inputMode="numeric" min="0" max="30" value={scoreB}
              onChange={(e) => setScoreB(e.target.value)} aria-label="Team B score" placeholder="0" />
          </label>
        </div>

        <div className="row">
          <button className="primary grow" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : editing ? 'Save changes' : 'Save game'}
          </button>
          {editing && <button type="button" onClick={onDone}>Cancel</button>}
        </div>
        {error && <p className="error">{error}</p>}
        {save.isError && <p className="error">Couldn't save: {save.error.message}</p>}
      </form>
    </section>
  );
}
