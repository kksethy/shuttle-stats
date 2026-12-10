import { useState } from 'react';
import { api } from '../lib/api';
import { localDate, money, payersOf } from '../lib/stats';
import {
  shortEmail, useAttendance, useExempt, useDayAccess, useMatches, useMe, usePlayerNames, usePlayers, useSave, useSessions,
} from '../lib/queries';
import AddMatchForm from './AddMatchForm';
import MatchList from './MatchList';

const niceDate = (d) => new Date(`${d}T00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

export default function TodayTab() {
  const [day, setDay] = useState(localDate);
  const { data: sessions = [], isLoading } = useSessions();
  const session = sessions.find((s) => s.played_on === day);
  const attendees = session?.attendees ?? [];
  const access = useDayAccess(session);

  return (
    <div className="stack">
      {access.isAdmin && <ToReview sessions={sessions} day={day} onPick={setDay} />}

      <label className="row">
        <span>Day</span>
        <input type="date" value={day} max={localDate()} onChange={(e) => e.target.value && setDay(e.target.value)} />
        {day !== localDate() && <button className="link" onClick={() => setDay(localDate())}>Back to today</button>}
      </label>

      {isLoading ? <p className="muted">Loading…</p> : (
        <>
          <ReviewBar session={session} access={access} />
          <Attendance day={day} attendees={attendees} canEdit={access.canEdit} />
          <Expenses day={day} session={session} canEdit={access.canEdit} />
          {access.canEdit && <AddMatchForm day={day} attendees={attendees} />}
          <DayMatches day={day} canEdit={access.canEdit} />
        </>
      )}
    </div>
  );
}

/** Admins: days with games or costs that nobody has reviewed yet. */
function ToReview({ sessions, day, onPick }) {
  const { data: matches = [] } = useMatches();
  const busy = new Set(matches.map((m) => m.session_id));
  const pending = sessions
    .filter((s) => !s.reviewed_at && (busy.has(s.id) || s.expenses.length > 0))
    .sort((a, b) => b.played_on.localeCompare(a.played_on));
  if (pending.length === 0) return null;

  return (
    <section className="card review-todo">
      <h2>To review <span className="muted">({pending.length})</span></h2>
      <div className="chips">
        {pending.map((s) => (
          <button key={s.id} className={`chip ${s.played_on === day ? 'on' : ''}`} onClick={() => onPick(s.played_on)}>
            {niceDate(s.played_on)}
          </button>
        ))}
      </div>
    </section>
  );
}

function ReviewBar({ session, access }) {
  const review = useSave(api.setDayReviewed, ['sessions']);
  if (!session) return null;

  if (access.locked) {
    return (
      <div className="reviewed">
        <span>
          ✓ Reviewed by <strong>{shortEmail(session.reviewed_by)}</strong>
          {!access.isAdmin && <span className="muted small"> · locked, ask an admin to change it</span>}
        </span>
        {access.isAdmin && (
          <button className="small" disabled={review.isPending}
            onClick={() => review.mutate({ sessionId: session.id, reviewed: false })}>Reopen</button>
        )}
        {review.isError && <p className="error">{review.error.message}</p>}
      </div>
    );
  }

  if (!access.isAdmin) return null;
  return (
    <div className="unreviewed">
      <span className="small">Check the games and costs below, fix anything wrong, then lock the day.</span>
      <button className="primary small" disabled={review.isPending}
        onClick={() => review.mutate({ sessionId: session.id, reviewed: true })}>✓ Mark reviewed</button>
      {review.isError && <p className="error">{review.error.message}</p>}
    </div>
  );
}

function Attendance({ day, attendees, canEdit }) {
  const { data: players = [], isLoading } = usePlayers();
  const attendance = useAttendance();
  const shown = canEdit ? players : players.filter((p) => attendees.includes(p.id));

  return (
    <section className="card">
      <h2>Who came? <span className="muted">({attendees.length})</span></h2>
      {!isLoading && players.length === 0 && <p className="muted">Add players on the Players tab first.</p>}
      <div className="chips">
        {shown.map((p) => {
          const present = attendees.includes(p.id);
          return (
            <button key={p.id} className={`chip ${present ? 'on' : ''}`} aria-pressed={present} disabled={!canEdit}
              onClick={() => attendance.mutate({ playedOn: day, playerId: p.id, present: !present })}>
              {present ? '✓ ' : ''}{p.name}
            </button>
          );
        })}
      </div>
      {attendance.isError && <p className="error">Couldn't save: {attendance.error.message}</p>}
    </section>
  );
}

function Expenses({ day, session, canEdit }) {
  const { data: players = [] } = usePlayers();
  const { data: me } = useMe();
  const nameOf = usePlayerNames();
  const [description, setDescription] = useState('Court');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState('');

  const add = useSave(async () => {
    const sessionId = await api.ensureSession(day);
    await api.addExpense({ sessionId, description: description.trim(), amount: Number(amount), paidBy });
  }, ['sessions'], { onSuccess: () => { setAmount(''); setDescription('Shuttles'); } });
  const remove = useSave(api.deleteExpense, ['sessions']);

  const expenses = session?.expenses ?? [];
  const total = expenses.reduce((s, e) => s + Number(e.amount), 0);
  const exempt = useExempt();
  const people = payersOf(session?.attendees ?? [], exempt).length;
  const skipped = (session?.attendees ?? []).filter((id) => exempt.has(id));

  function handleSubmit(e) {
    e.preventDefault();
    if (!description.trim() || !(Number(amount) > 0) || !paidBy) return;
    add.mutate();
  }

  return (
    <section className="card">
      <h2>Costs</h2>
      {expenses.length === 0 && !canEdit && <p className="muted">No costs.</p>}
      {expenses.length > 0 && (
        <ul className="list">
          {expenses.map((e) => (
            <li key={e.id}>
              <span>
                {e.description} · paid by {nameOf(e.paid_by)}
                {me?.isAdmin && e.entered_by && <span className="muted small"> · added by {shortEmail(e.entered_by)}</span>}
              </span>
              <span className="row">
                <strong>{money(e.amount)}</strong>
                {canEdit && (
                  <button className="icon" aria-label={`Delete ${e.description}`}
                    onClick={() => confirm(`Delete "${e.description}" (${money(e.amount)})?`) && remove.mutate(e.id)}>✕</button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {total > 0 && (
        people > 0
          ? <p className="muted">{money(total)} ÷ {people} people = <strong>{money(Math.round((total / people) * 100) / 100)}</strong> each</p>
          : <p className="warning">Mark who came, so this can be split.</p>
      )}
      {total > 0 && skipped.length > 0 && <p className="muted small">Not paying: {skipped.map(nameOf).join(', ')}</p>}

      {canEdit && (
        <form onSubmit={handleSubmit} className="expense-form">
          <input aria-label="What for" value={description} onChange={(e) => setDescription(e.target.value)}
            list="expense-kinds" placeholder="Court, shuttles…" />
          <datalist id="expense-kinds"><option value="Court" /><option value="Shuttles" /></datalist>
          <input aria-label="Amount" type="number" inputMode="decimal" min="0.01" step="0.01" value={amount}
            onChange={(e) => setAmount(e.target.value)} placeholder="₹" />
          <select aria-label="Paid by" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
            <option value="">Paid by…</option>
            {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className="primary" disabled={add.isPending || !(Number(amount) > 0) || !paidBy}>Add</button>
        </form>
      )}
      {(add.isError || remove.isError) && <p className="error">{(add.error ?? remove.error).message}</p>}
    </section>
  );
}

function DayMatches({ day, canEdit }) {
  const { data: matches = [] } = useMatches();
  const todays = matches.filter((m) => m.played_on === day);
  return (
    <section className="card">
      <h2>Games <span className="muted">({todays.length})</span></h2>
      {todays.length === 0 ? <p className="muted">No games yet.</p> : <MatchList matches={todays} canEdit={canEdit} />}
    </section>
  );
}
