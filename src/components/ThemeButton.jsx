import { useEffect, useState } from 'react';

// index.html sets data-theme before the first paint, so the page never flashes the
// wrong colours. Until someone picks a mode here, the app follows the phone's setting.
const KEY = 'shuttle-stats-theme';
const phoneDark = window.matchMedia('(prefers-color-scheme: dark)');

function savedTheme() {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'dark' || saved === 'light' ? saved : null;
  } catch {
    return null; // storage blocked: just follow the phone
  }
}

const currentTheme = () => savedTheme() ?? (phoneDark.matches ? 'dark' : 'light');

export default function ThemeButton() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? currentTheme());

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const onPhoneChange = () => { if (!savedTheme()) setTheme(currentTheme()); };
    phoneDark.addEventListener('change', onPhoneChange);
    return () => phoneDark.removeEventListener('change', onPhoneChange);
  }, []);

  const next = theme === 'dark' ? 'light' : 'dark';
  const label = `Switch to ${next === 'light' ? 'bright' : 'dark'} mode`;

  return (
    <button
      type="button"
      className="icon"
      title={label}
      aria-label={label}
      onClick={() => {
        try { localStorage.setItem(KEY, next); } catch { /* not remembered, still switches */ }
        setTheme(next);
      }}
    >
      <span aria-hidden="true">{next === 'light' ? '☀️' : '🌙'}</span>
    </button>
  );
}
