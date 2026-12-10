import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { usePlayers } from '../lib/queries';

export default function AddPlayerForm() {
  const [name, setName] = useState('');
  const [error, setError] = useState(null);
  const queryClient = useQueryClient();
  const { data: players = [] } = usePlayers();

  const mutation = useMutation({
    mutationFn: api.addPlayer,
    onSuccess: () => {
      setName('');
      queryClient.invalidateQueries({ queryKey: ['players'] }); // refetch the list
    },
  });

  function handleSubmit(e) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    if (players.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
      setError(`${trimmed} is already a player.`);
      return;
    }
    setError(null);
    mutation.mutate(trimmed);
  }

  return (
    <section className="card">
      <h2>Add a player</h2>
      <form onSubmit={handleSubmit} className="row">
        <input aria-label="Player name" value={name} onChange={(e) => setName(e.target.value)}
          placeholder="Name" maxLength={40} />
        <button className="primary" disabled={mutation.isPending || !name.trim()}>
          {mutation.isPending ? 'Adding…' : 'Add'}
        </button>
      </form>
      {error && <p className="error">{error}</p>}
      {mutation.isError && <p className="error">Couldn't add: {mutation.error.message}</p>}
    </section>
  );
}
