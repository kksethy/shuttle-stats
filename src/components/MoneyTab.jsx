import { useState } from 'react';
import { api } from '../lib/api';
import { balances, localDate, money, payersOf, settleUp } from '../lib/stats';
import {
  useBulkCosts, useExempt, useMe, usePayments, usePlayerNames, usePlayers, useSave, useSessions,
} from '../lib/queries';
import BulkCosts from './BulkCosts';

export default function MoneyTab() {
  const { data: sessions = [], isLoading: l1, error: e1 } = useSessions();
  const { data: payments = [], isLoading: l2, error: e2 } = usePayments();
  const { data: bulkCosts = [], isLoading: l3, error: e3 } = useBulkCosts();
  const exempt = useExempt();
  const nameOf = usePlayerNames();
  const addPayment = useSave(api.addPayment, ['payments']);

  if (l1 || l2 || l3) return <p className="muted">Loading…</p>;
  if (e1 || e2 || e3) return <p className="error">{(e1 ?? e2 ?? e3).message}</p>;

  const map = balances(sessions, payments, { bulkCosts, exempt });
  const rows = [...map.entries()].sort((a, b) => b[1].balance - a[1].balance);
  const transfers = settleUp(map);

  const month = localDate().slice(0, 7);
  const monthTotal = sessions
    .filter((s) => s.played_on.startsWith(month))
    .flatMap((s) => s.expenses)
    .reduce((sum, e) => sum + Number(e.amount), 0)
    + bulkCosts.filter((b) => b.bought_on.startsWith(month)).reduce((sum, b) => sum + Number(b.amount), 0);
  const unsplit = sessions.filter((s) => s.expenses.length > 0 && payersOf(s.attendees, exempt).length === 0);

  return (
    <div className="stack">
      <section className="card">
        <h2>Balances</h2>
        <p className="muted small">Spent this month: <strong>{money(monthTotal)}</strong>. Day costs are split among who came; bookings and bulk buys among the people ticked.</p>
        {exempt.size > 0 && <p className="muted small">Not paying: {[...exempt].map(nameOf).join(', ')}</p>}
        {unsplit.length > 0 && (
          <p className="warning">
            Not split yet (nobody who pays was marked present): {unsplit.map((s) => s.played_on).join(', ')}
          </p>
        )}
        {rows.length === 0 ? <p className="muted">No costs yet.</p> : (
          <table className="table">
            <thead><tr><th className="left">Player</th><th>Paid</th><th>Share</th><th>Balance</th></tr></thead>
            <tbody>
              {rows.map(([id, b]) => (
                <tr key={id}>
                  <td className="left">{nameOf(id)}</td>
                  <td>{money(b.paid)}</td>
                  <td>{money(b.share)}</td>
                  <td className={b.balance > 0 ? 'pos' : b.balance < 0 ? 'neg' : ''}>
                    <strong>{b.balance > 0 ? '+' : ''}{money(b.balance)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="muted small">+ means the group owes them · − means they owe</p>
      </section>

      <BulkCosts />

      <section className="card">
        <h2>Settle up</h2>
        {transfers.length === 0 ? <p className="muted">Everyone is square. 🎉</p> : (
          <ul className="list">
            {transfers.map((t) => (
              <li key={`${t.from}-${t.to}`}>
                <span><strong>{nameOf(t.from)}</strong> pays <strong>{nameOf(t.to)}</strong> {money(t.amount)}</span>
                <button className="small" disabled={addPayment.isPending}
                  onClick={() => confirm(`Record that ${nameOf(t.from)} paid ${nameOf(t.to)} ${money(t.amount)}?`)
                    && addPayment.mutate(t)}>
                  Mark paid
                </button>
              </li>
            ))}
          </ul>
        )}
        {addPayment.isError && <p className="error">{addPayment.error.message}</p>}
      </section>

      <RecordPayment />
      <PaymentHistory payments={payments} />
    </div>
  );
}

function RecordPayment() {
  const { data: players = [] } = usePlayers();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const add = useSave(api.addPayment, ['payments'], { onSuccess: () => setAmount('') });
  const valid = from && to && from !== to && Number(amount) > 0;

  return (
    <section className="card">
      <h2>Record a payment</h2>
      <form className="payment-form" onSubmit={(e) => {
        e.preventDefault();
        if (valid) add.mutate({ from, to, amount: Number(amount) });
      }}>
        <select aria-label="Who paid" value={from} onChange={(e) => setFrom(e.target.value)}>
          <option value="">Who paid</option>
          {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <span className="muted">→</span>
        <select aria-label="Paid to" value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="">To whom</option>
          {players.filter((p) => p.id !== from).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <input aria-label="Amount" type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="₹"
          value={amount} onChange={(e) => setAmount(e.target.value)} />
        <button className="primary" disabled={!valid || add.isPending}>Save</button>
      </form>
      {add.isError && <p className="error">{add.error.message}</p>}
    </section>
  );
}

function PaymentHistory({ payments }) {
  const nameOf = usePlayerNames();
  const { data: me } = useMe();
  const remove = useSave(api.deletePayment, ['payments']);
  if (payments.length === 0) return null;

  return (
    <section className="card">
      <h2>Payments</h2>
      <ul className="list">
        {payments.map((p) => (
          <li key={p.id}>
            <span>
              <span className="muted small">{p.paid_on}</span>{' '}
              {nameOf(p.from_player)} → {nameOf(p.to_player)}
            </span>
            <span className="row">
              <strong>{money(p.amount)}</strong>
              {me?.isAdmin && (
                <button className="icon" aria-label="Delete payment"
                  onClick={() => confirm('Delete this payment?') && remove.mutate(p.id)}>✕</button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {remove.isError && <p className="error">{remove.error.message}</p>}
    </section>
  );
}
