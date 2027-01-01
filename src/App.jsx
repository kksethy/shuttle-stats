import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { demoMode } from './lib/api';
import { resetDemo, toggleDemoRole } from './lib/demoStore';
import { supabase } from './lib/supabase';
import { shortEmail, useMe, useRealtime } from './lib/queries';
import SignIn from './components/SignIn';
import ThemeButton from './components/ThemeButton';
import TodayTab from './components/TodayTab';
import StatsTab from './components/StatsTab';
import MoneyTab from './components/MoneyTab';
import PlayersTab from './components/PlayersTab';

const TABS = [
  { id: 'today', label: 'Today', icon: '🏸', Screen: TodayTab },
  { id: 'stats', label: 'Stats', icon: '🏆', Screen: StatsTab },
  { id: 'money', label: 'Money', icon: '💰', Screen: MoneyTab },
  { id: 'players', label: 'Players', icon: '👥', Screen: PlayersTab },
];

// The open tab lives in the URL (#stats), so refresh and the back button keep it.
function useHashTab() {
  const read = () => {
    const hash = window.location.hash.slice(1);
    return TABS.some((t) => t.id === hash) ? hash : 'today';
  };
  const [tab, setTab] = useState(read);
  useEffect(() => {
    const onHash = () => setTab(read());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return [tab, (id) => { window.location.hash = id; }];
}

function useAuthSession() {
  const [session, setSession] = useState(undefined); // undefined = still checking
  const queryClient = useQueryClient();
  useEffect(() => {
    if (demoMode) return undefined;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      // A different person may have signed in: forget the previous person's data.
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') queryClient.clear();
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient]);
  return demoMode ? { demo: true } : session;
}

export default function App() {
  const session = useAuthSession();
  const [tab, setTab] = useHashTab();
  const queryClient = useQueryClient();
  useRealtime(Boolean(session));
  const { data: me } = useMe();

  if (session === undefined) return <p className="center muted">Loading…</p>;
  if (session === null) return <SignIn />;

  const { Screen } = TABS.find((t) => t.id === tab);

  return (
    <div className="app">
      <header className="topbar">
        <h1>Shuttle Stats</h1>
        <div className="row">
          {me && (
            <span className={`badge ${me.isAdmin ? 'admin' : ''}`} title={me.email}>
              {me.isAdmin ? 'Admin' : shortEmail(me.email)}
            </span>
          )}
          <ThemeButton />
          {demoMode ? (
            <button
              className="link"
              onClick={() => {
                if (!confirm('Erase the demo data and start again with the sample data?')) return;
                resetDemo();
                queryClient.invalidateQueries();
              }}
            >
              Reset
            </button>
          ) : (
            <button className="link" onClick={() => supabase.auth.signOut()}>Sign out</button>
          )}
        </div>
      </header>

      {demoMode && (
        <p className="banner">
          Demo mode: data is saved only on this device. Add your Supabase keys to <code>.env.local</code> to share it.{' '}
          <button className="link small" onClick={() => { toggleDemoRole(); queryClient.invalidateQueries(); }}>
            Try as {me?.isAdmin ? 'a regular player' : 'an admin'}
          </button>
        </p>
      )}

      <main className="screen">
        <Screen />
      </main>

      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} className={t.id === tab ? 'active' : ''} onClick={() => setTab(t.id)}
            aria-current={t.id === tab ? 'page' : undefined}>
            <span aria-hidden="true">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
