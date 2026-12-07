import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

export default function PlayersList() {
  const [players, setPlayers] = useState([]);      // the data
  const [loading, setLoading] = useState(true);    // start in "loading"
  const [error, setError] = useState(null);        // no error yet

  useEffect(() => {
    let ignore = false;

    async function loadPlayers() {
      const { data, error: fetchError } = await supabase
        .from('players')
        .select('id, name, avatar_url')
        .order('name');

      if (ignore) return;                    // component unmounted, so skip setState
      if (fetchError) setError(fetchError.message);
      else setPlayers(data);
      setLoading(false);
    }

    loadPlayers();
    return () => { ignore = true; };         // cleanup
  }, []);                                    // run once, after the first render

  if (loading) return <p>Loading…</p>;
  if (error) return <p>Error: {error}</p>;
  if (players.length === 0) return <p>No players yet.</p>;

  return (
    <ul>
      {players.map((player) => (
        <li key={player.id}>{player.name}</li>
      ))}
    </ul>
  );
}