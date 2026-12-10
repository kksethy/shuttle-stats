// Costs paid in advance for many days: a 3-6 month court booking, a box of shuttles.
// Each one is split equally among the players ticked when it was added
// (players marked "doesn't pay" are always left out).
import { useState } from 'react';
import { api } from '../lib/api';
import { localDate, money, payersOf } from '../lib/stats';
import { shortEmail, useBulkCosts, useExempt, useMe, usePlayerNames, usePlayers, useSave, useSessions } from '../lib/queries';

const KINDS = { court: '🏟️ Court booking', shuttles: '🏸 Shuttles', other: '🧾 Other' };

const shortDate = (d) =>
  new Date(`${d}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });

export default function BulkCosts() {
  const { data: costs = [], isLoading, error } = useBulkCosts();
  const { data: me } = useMe();
  const [adding, setAdding] = useState(false);
  const remove = useSave(api.deleteBulkCost, ['bulk']);

  return (
    <section className="card">
      <div className="row between">
        <h2>Bookings &amp; bulk buys</h2>
        {!adding && <button className="small" onClick={() => setAdding(true)}>+ Add</button>}
      </div>
      <p className="muted small">Court booked for months, shuttle boxes: paid once, split among the people ticked.</p>
      {adding && <AddBulkCost onDone={() => setAdding(false)} />}
      {isLoading && <p className="muted">Loading…</p>}
      {error && <p className="error">{error.message}</p>}
      {!isLoading && costs.length === 0 && !adding && <p className="muted">None yet.</p>}
      {costs.length > 0 && (
        <ul className="list bulk-list">
          {costs.map((c) => (
            <BulkCostRow key={c.id} cost={c} isAdmin={me?.isAdmin}
              onDelete={() => confirm(`Delete "${c.description || KINDS[c.kind]}" (${money(c.amount)})?`) && remove.mutate(c.id)} />
          ))}
        </ul>
      )}
      {remove.isError && <p className="error">{remove.error.message}</p>}
    </section>
  );
}

function BulkCostRow({ cost: c, isAdmin, onDelete }) {
  const nameOf = usePlayerNames();
  const exempt = useExempt();
  const { data: sessions = [] } = useSessions();
  const payers = payersOf(c.split_among, exempt);
  const each = payers.length ? Math.round((c.amount / payers.length) * 100) / 100 : 0;
  const left = c.split_among.filter((id) => exempt.has(id));

  // For a booking with dates: how many days were played in that period so far.
  const daysPlayed = c.covers_from
    ? sessions.filter((s) => s.played_on >= c.covers_from && s.played_on <= (c.covers_to ?? '9999-12-31')
        && s.attendees.length).length
    : 0;
  const names = (ids) => ids.map(nameOf).sort().join(', ');

  return (
    <li className="bulk">
      <div className="row between">
        <strong>{c.description || KINDS[c.kind]}</strong>
        <span className="row">
          <strong>{money(c.amount)}</strong>
          {isAdmin && <button className="icon" aria-label="Delete" onClick={onDelete}>✕</button>}
        </span>
      </div>
      <div className="muted small">
        {KINDS[c.kind]} · paid by {nameOf(c.paid_by)} on {shortDate(c.bought_on)}
        {c.covers_from && <> · for {shortDate(c.covers_from)} – {c.covers_to ? shortDate(c.covers_to) : 'open'}</>}
        {isAdmin && c.entered_by && <> · added by {shortEmail(c.entered_by)}</>}
      </div>
      {payers.length ? (
        <div className="small">
          Split {payers.length} ways: <strong>{money(each)}</strong> each
          <span className="muted"> ({names(payers)})</span>
        </div>
      ) : <div className="warning small">Nobody left to split this with.</div>}
      {left.length > 0 && <div className="muted small">Not paying: {names(left)}</div>}
      {daysPlayed > 0 && (
        <div className="muted small">{daysPlayed} day{daysPlayed > 1 ? 's' : ''} played in this booking so far</div>
      )}
    </li>
  );
}

function AddBulkCost({ onDone }) {
  const { data: players = [] } = usePlayers();
  const today = localDate();
  const [kind, setKind] = useState('court');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState('');
  const [boughtOn, setBoughtOn] = useState(today);
  const [coversFrom, setCoversFrom] = useState(today);
  const [coversTo, setCoversTo] = useState('');
  // Everyone who pays is ticked to start with.
  const [among, setAmong] = useState(() => new Set(players.filter((p) => p.pays_share !== false).map((p) => p.id)));
  const add = useSave(api.addBulkCost, ['bulk'], { onSuccess: onDone });

  const valid = Number(amount) > 0 && paidBy && among.size > 0 && (!coversTo || !coversFrom || coversTo >= coversFrom);
  const each = among.size ? Number(amount || 0) / among.size : 0;

  function toggle(playerId) {
    const next = new Set(among);
    if (next.has(playerId)) next.delete(playerId); else next.add(playerId);
    setAmong(next);
  }

  function setMonths(n) {
    const end = new Date(`${coversFrom || today}T00:00`);
    end.setMonth(end.getMonth() + n);
    end.setDate(end.getDate() - 1);
    setCoversTo(localDate(end));
  }

  function submit(e) {
    e.preventDefault();
    if (!valid) return;
    add.mutate({
      kind, description: description.trim(), amount: Number(amount), paidBy, boughtOn,
      coversFrom: kind === 'court' ? coversFrom : null,
      coversTo: kind === 'court' ? coversTo : null,
      splitAmong: [...among],
    });
  }

  return (
    <form className="bulk-form" onSubmit={submit}>
      <div className="chips">
        {Object.entries(KINDS).map(([k, label]) => (
          <button key={k} type="button" className={`chip ${kind === k ? 'on' : ''}`} aria-pressed={kind === k}
            onClick={() => setKind(k)}>{label}</button>
        ))}
      </div>
      <input aria-label="Description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={60}
        placeholder={kind === 'court' ? 'e.g. Court 2, Jan–Mar' : kind === 'shuttles' ? 'e.g. Yonex Mavis box' : 'What for'} />
      <div className="two">
        <input aria-label="Amount" type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="Total ₹"
          value={amount} onChange={(e) => setAmount(e.target.value)} />
        <select aria-label="Paid by" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
          <option value="">Paid by…</option>
          {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <label className="small muted">Paid on <input type="date" value={boughtOn} onChange={(e) => setBoughtOn(e.target.value)} /></label>

      {kind === 'court' && (
        <div className="stack-sm">
          <div className="two">
            <label className="small muted">From <input type="date" value={coversFrom} onChange={(e) => setCoversFrom(e.target.value)} /></label>
            <label className="small muted">To <input type="date" value={coversTo} onChange={(e) => setCoversTo(e.target.value)} /></label>
          </div>
          <div className="row">
            <span className="muted small">Booked for</span>
            {[3, 4, 6].map((n) => <button key={n} type="button" className="small" onClick={() => setMonths(n)}>{n} months</button>)}
          </div>
        </div>
      )}

      <div>
        <div className="muted small">Split among ({among.size})</div>
        <div className="chips">
          {players.map((p) => {
            const excluded = p.pays_share === false;
            const on = among.has(p.id) && !excluded;
            return (
              <button key={p.id} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} disabled={excluded}
                title={excluded ? "Doesn't pay (set on the Players tab)" : undefined}
                onClick={() => toggle(p.id)}>
                {on ? '✓ ' : ''}{p.name}{excluded ? ' · not paying' : ''}
              </button>
            );
          })}
        </div>
      </div>
      {Number(amount) > 0 && among.size > 0 && (
        <p className="muted">{money(Number(amount))} ÷ {among.size} = <strong>{money(Math.round(each * 100) / 100)}</strong> each</p>
      )}
      <div className="row">
        <button className="primary" disabled={!valid || add.isPending}>Save</button>
        <button type="button" onClick={onDone}>Cancel</button>
      </div>
      {add.isError && <p className="error">{add.error.message}</p>}
    </form>
  );
}
