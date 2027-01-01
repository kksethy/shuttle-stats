import { useState } from 'react';
import { supabase } from '../lib/supabase';
import ThemeButton from './ThemeButton';

// Passwordless sign-in: Supabase emails a link, tapping it signs you in.
export default function SignIn() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('idle'); // idle | sending | sent
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setStatus('sending');
    setError(null);
    const { error: sendError } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    if (sendError) {
      setError(sendError.message);
      setStatus('idle');
    } else {
      setStatus('sent');
    }
  }

  return (
    <div className="signin">
      <h1>🏸 Shuttle Stats</h1>
      {status === 'sent' ? (
        <p>Check <strong>{email}</strong> for a sign-in link, and open it on this phone.</p>
      ) : (
        <form onSubmit={handleSubmit} className="card stack">
          <label htmlFor="email">Your email</label>
          <input id="email" type="email" required autoComplete="email" value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          <button className="primary" disabled={status === 'sending'}>
            {status === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
          </button>
          {error && <p className="error">{error}</p>}
        </form>
      )}
      <div><ThemeButton /></div>
    </div>
  );
}
