import { useState } from 'react';
import { api } from '../lib/api';
import { useMe, usePlayers, useSave } from '../lib/queries';

export default function PlayersList() {
  // useQuery replaces the useEffect + three useState version: it handles
  // loading, errors, caching and refetching for us.
  const { data: players = [], isLoading, error } = usePlayers();
  const { data: me } = useMe();
  const [editing, setEditing] = useState(null); // { id, name } while renaming
  const setPays = useSave(api.setPaysShare, ['players']);
  const rename = useSave(api.renamePlayer, ['players'], { onSuccess: () => setEditing(null) });

  if (isLoading) return <p className="muted">Loading…</p>;
  if (error) return <p className="error">Error: {error.message}</p>;

  function save(e) {
    e.preventDefault();
    const name = editing.name.trim();
    const current = players.find((p) => p.id === editing.id)?.name;
    if (!name || name === current) { setEditing(null); return; }
    rename.mutate({ id: editing.id, name });
  }

  return (
    <section className="card">
      <h2>Players <span className="muted">({players.length})</span></h2>
      {players.length === 0 ? <p className="muted">No players yet.</p> : (
        <ul className="list">
          {players.map((player) => (
            <li key={player.id}>
              {editing?.id === player.id ? (
                <form onSubmit={save} className="row grow">
                  <input aria-label={`New name for ${player.name}`} value={editing.name} autoFocus maxLength={40}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                  <button className="primary small" disabled={rename.isPending}>Save</button>
                  <button type="button" className="small" onClick={() => setEditing(null)}>Cancel</button>
                </form>
              ) : (
                <>
                  <span>
                    {player.name}
                    {player.pays_share === false && <span className="tag">not paying</span>}
                  </span>
                  {me?.isAdmin && (
                    <span className="row">
                      <button className="link small" disabled={setPays.isPending}
                        onClick={() => setPays.mutate({ id: player.id, paysShare: player.pays_share === false })}>
                        {player.pays_share === false ? 'Include in costs' : 'Exclude from costs'}
                      </button>
                      <button className="link small" onClick={() => setEditing({ id: player.id, name: player.name })}>
                        Rename
                      </button>
                    </span>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {!me?.isAdmin && players.length > 0 && <p className="muted small">Only admins can rename players or change who pays.</p>}
      {me?.isAdmin && players.length > 0 && (
        <p className="muted small">"Exclude from costs" leaves a player out of every split, including past days and bookings. They still play and keep their stats.</p>
      )}
      {setPays.isError && <p className="error">{setPays.error.message}</p>}
      {rename.isError && <p className="error">{rename.error.message}</p>}
    </section>
  );
}
