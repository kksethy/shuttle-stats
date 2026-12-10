import { useState } from 'react';
import { api } from '../lib/api';
import { useAdmins, useMe, useSave } from '../lib/queries';

// Admins review each day's games and costs, fix mistakes, then lock the day.
export default function AdminsCard() {
  const { data: admins = [], isLoading } = useAdmins();
  const { data: me } = useMe();
  const [email, setEmail] = useState('');
  const [error, setError] = useState(null);
  const add = useSave(api.addAdmin, ['admins', 'me'], { onSuccess: () => setEmail('') });
  const remove = useSave(api.removeAdmin, ['admins', 'me']);

  function handleSubmit(e) {
    e.preventDefault();
    const clean = email.trim().toLowerCase();
    if (!clean.includes('@')) { setError('Enter the email they sign in with.'); return; }
    if (admins.some((a) => a.email === clean)) { setError(`${clean} is already an admin.`); return; }
    setError(null);
    add.mutate(clean);
  }

  function handleRemove(adminEmail) {
    const self = adminEmail === me?.email?.toLowerCase();
    if (self && admins.length === 1) {
      setError("You're the only admin. Add another admin first.");
      return;
    }
    const question = self
      ? 'Remove yourself as admin? You will no longer be able to review days.'
      : `Remove ${adminEmail} as admin?`;
    if (confirm(question)) remove.mutate(adminEmail);
  }

  return (
    <section className="card">
      <h2>Admins</h2>
      <p className="muted small">
        Admins check each day&apos;s games and costs, fix mistakes, then mark the day reviewed, which locks it.
        Admins can also rename players and delete payments.
      </p>
      {isLoading ? <p className="muted">Loading…</p> : admins.length === 0 ? (
        <p className="warning">No admins yet. Add the first one in Supabase (see the README).</p>
      ) : (
        <ul className="list">
          {admins.map((a) => (
            <li key={a.email}>
              <span>
                {a.email}
                {a.email === me?.email?.toLowerCase() && <span className="muted small"> (you)</span>}
              </span>
              {me?.isAdmin && (
                <button className="link small" disabled={remove.isPending} onClick={() => handleRemove(a.email)}>Remove</button>
              )}
            </li>
          ))}
        </ul>
      )}

      {me?.isAdmin && (
        <form onSubmit={handleSubmit} className="row" style={{ marginTop: 10 }}>
          <input aria-label="New admin email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="friend@example.com" />
          <button className="primary" disabled={add.isPending || !email.trim()}>Add</button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
      {(add.isError || remove.isError) && <p className="error">{(add.error ?? remove.error).message}</p>}
    </section>
  );
}
