import { useState } from 'react';
import { api } from '../lib/api';
import { winnerOf } from '../lib/stats';
import { shortEmail, usePlayerNames, useSave } from '../lib/queries';
import AddMatchForm from './AddMatchForm';

export default function MatchList({ matches, canEdit }) {
  const nameOf = usePlayerNames();
  const remove = useSave(api.deleteMatch, ['matches']);
  const [editing, setEditing] = useState(null); // id of the game being edited

  const names = (m, team) => m.players.filter((p) => p.team === team).map((p) => nameOf(p.player_id)).join(' & ');

  return (
    <>
      <ul className="list matches">
        {matches.map((m) => {
          if (editing === m.id) {
            return (
              <li key={m.id} className="editing">
                <AddMatchForm match={m} onDone={() => setEditing(null)} />
              </li>
            );
          }
          const winner = winnerOf(m);
          return (
            <li key={m.id}>
              <span className={winner === 'A' ? 'won' : ''}>{names(m, 'A')}</span>
              <strong className="score">{m.team_a_score}–{m.team_b_score}</strong>
              <span className={winner === 'B' ? 'won' : ''}>{names(m, 'B')}</span>
              <span className="actions">
                {canEdit && (
                  <>
                    <button className="icon" aria-label="Edit game" onClick={() => setEditing(m.id)}>✎</button>
                    <button className="icon" aria-label="Delete game"
                      onClick={() => confirm(`Delete ${names(m, 'A')} ${m.team_a_score}–${m.team_b_score} ${names(m, 'B')}?`)
                        && remove.mutate(m.id)}>✕</button>
                  </>
                )}
              </span>
              <span className="byline">
                {m.type === 'singles' ? 'Singles' : 'Doubles'} · added by {shortEmail(m.entered_by)}
                {m.edited_by && <> · <em>edited by {shortEmail(m.edited_by)}</em></>}
              </span>
            </li>
          );
        })}
      </ul>
      {remove.isError && <p className="error">Couldn't delete: {remove.error.message}</p>}
    </>
  );
}
