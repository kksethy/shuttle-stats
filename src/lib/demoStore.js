// Demo mode: the same functions as api.js, backed by this browser's
// localStorage instead of Supabase. Used when .env.local is missing,
// so you can try the app before setting up the database.
import { localDate } from './stats';

const KEY = 'shuttle-stats-demo';
const id = () => crypto.randomUUID();
const ADMIN = 'admin@demo';
const PLAYER = 'player@demo';

function seed() {
  const names = ['Asha', 'Kiran', 'Mohan', 'Priya', 'Ravi', 'Suresh'];
  const players = names.map((name) => ({ id: id(), name, avatar_url: null, pays_share: true }));
  const [asha, kiran, mohan, priya, ravi, suresh] = players.map((p) => p.id);

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const s1 = { id: id(), played_on: localDate(yesterday) };

  const at = (min) => new Date(yesterday.getTime() + min * 60000).toISOString();
  const matches = [
    { id: id(), session_id: s1.id, type: 'doubles', team_a_score: 21, team_b_score: 17, entered_by: PLAYER, created_at: at(0) },
    { id: id(), session_id: s1.id, type: 'doubles', team_a_score: 19, team_b_score: 21, entered_by: PLAYER, created_at: at(20) },
    { id: id(), session_id: s1.id, type: 'singles', team_a_score: 22, team_b_score: 20, entered_by: ADMIN, created_at: at(40) },
  ];
  const match_players = [
    [matches[0], [asha, kiran], [mohan, ravi]],
    [matches[1], [asha, mohan], [kiran, ravi]],
    [matches[2], [priya], [kiran]],
  ].flatMap(([m, a, b]) => [
    ...a.map((p) => ({ match_id: m.id, player_id: p, team: 'A' })),
    ...b.map((p) => ({ match_id: m.id, player_id: p, team: 'B' })),
  ]);

  return {
    actingAs: ADMIN, // demo only: switch between an admin and a regular player
    admins: [{ email: ADMIN, added_by: null, added_at: at(0) }],
    players,
    sessions: [s1],
    session_players: [asha, kiran, mohan, priya, ravi].map((p) => ({ session_id: s1.id, player_id: p })),
    expenses: [
      { id: id(), session_id: s1.id, description: 'Water bottles', amount: 250, paid_by: ravi, created_at: at(1) },
    ],
    matches,
    match_players,
    bulk_costs: [
      {
        id: id(), kind: 'court', description: 'Court booking, 3 months', amount: 18000, paid_by: kiran,
        bought_on: localDate(yesterday), covers_from: localDate(yesterday), covers_to: localDate(new Date(yesterday.getTime() + 90 * 864e5)),
        split_among: players.map((p) => p.id), entered_by: ADMIN, created_at: at(0),
      },
      {
        id: id(), kind: 'shuttles', description: 'Shuttle box (12 tubes)', amount: 2400, paid_by: suresh,
        bought_on: localDate(yesterday), covers_from: null, covers_to: null,
        split_among: players.map((p) => p.id), entered_by: PLAYER, created_at: at(1),
      },
    ],
    payments: [],
  };
}

function load() {
  const saved = localStorage.getItem(KEY);
  if (saved) {
    const old = JSON.parse(saved);
    old.actingAs ??= ADMIN; // demo data saved before admins existed
    old.bulk_costs ??= []; // saved before bulk costs existed
    for (const p of old.players) p.pays_share ??= true;
    old.admins ??= [{ email: ADMIN, added_by: null, added_at: new Date().toISOString() }];
    return old;
  }
  const db = seed();
  localStorage.setItem(KEY, JSON.stringify(db));
  return db;
}

// Loaded on first use, so live mode never touches localStorage.
let db = null;

/** Every demo call starts here: loads the data, then pauses like a network call. */
function wait() {
  db ??= load();
  return new Promise((r) => setTimeout(r, 150));
}
const save = () => localStorage.setItem(KEY, JSON.stringify(db));

// The same rules as the database's access rules in schema.sql.
const isAdmin = () => db.admins.some((a) => a.email === db.actingAs);
const dayIsOpen = (sessionId) => !db.sessions.find((s) => s.id === sessionId)?.reviewed_at;
const LOCKED = 'Not allowed: this day is locked or needs an admin.';
function allowDay(sessionId) {
  if (!dayIsOpen(sessionId) && !isAdmin()) throw new Error(LOCKED);
}
function allowAdmin() {
  if (!isAdmin()) throw new Error(LOCKED);
}

export async function getMe() {
  await wait();
  return { email: db.actingAs, isAdmin: isAdmin() };
}

/** Demo only: switch between the admin and a regular player. */
export function toggleDemoRole() {
  db ??= load();
  db.actingAs = db.actingAs === ADMIN ? PLAYER : ADMIN;
  save();
}

export async function getAdmins() {
  await wait();
  return [...db.admins].sort((a, b) => a.email.localeCompare(b.email));
}

export async function addAdmin(email) {
  await wait();
  allowAdmin();
  const clean = email.trim().toLowerCase();
  if (db.admins.some((a) => a.email === clean)) throw new Error(`${clean} is already an admin.`);
  db.admins.push({ email: clean, added_by: db.actingAs, added_at: new Date().toISOString() });
  save();
}

export async function removeAdmin(email) {
  await wait();
  allowAdmin();
  db.admins = db.admins.filter((a) => a.email !== email);
  save();
}

export async function setDayReviewed({ sessionId, reviewed }) {
  await wait();
  if (!isAdmin()) throw new Error('Only admins can review a day.');
  const s = db.sessions.find((x) => x.id === sessionId);
  s.reviewed_by = reviewed ? db.actingAs : null;
  s.reviewed_at = reviewed ? new Date().toISOString() : null;
  save();
}

export async function getPlayers() {
  await wait();
  return [...db.players].sort((a, b) => a.name.localeCompare(b.name));
}

export async function addPlayer(name) {
  await wait();
  const player = { id: id(), name, avatar_url: null, pays_share: true };
  db.players.push(player);
  save();
  return player;
}

export async function renamePlayer({ id: playerId, name }) {
  await wait();
  allowAdmin();
  db.players.find((p) => p.id === playerId).name = name;
  save();
}

export async function setPaysShare({ id: playerId, paysShare }) {
  await wait();
  allowAdmin();
  db.players.find((p) => p.id === playerId).pays_share = paysShare;
  save();
}

export async function getBulkCosts() {
  await wait();
  return [...db.bulk_costs].sort((a, b) => b.bought_on.localeCompare(a.bought_on) || b.created_at.localeCompare(a.created_at));
}

export async function addBulkCost({ kind, description, amount, paidBy, boughtOn, coversFrom, coversTo, splitAmong }) {
  await wait();
  db.bulk_costs.push({
    id: id(), kind, description, amount, paid_by: paidBy, bought_on: boughtOn,
    covers_from: coversFrom || null, covers_to: coversTo || null, split_among: splitAmong,
    entered_by: db.actingAs, created_at: new Date().toISOString(),
  });
  save();
}

export async function deleteBulkCost(costId) {
  await wait();
  allowAdmin();
  db.bulk_costs = db.bulk_costs.filter((b) => b.id !== costId);
  save();
}

export async function getSessions() {
  await wait();
  return [...db.sessions]
    .sort((a, b) => a.played_on.localeCompare(b.played_on))
    .map((s) => ({
      ...s,
      attendees: db.session_players.filter((sp) => sp.session_id === s.id).map((sp) => sp.player_id),
      expenses: db.expenses.filter((e) => e.session_id === s.id),
    }));
}

export async function ensureSession(playedOn) {
  await wait();
  let s = db.sessions.find((x) => x.played_on === playedOn);
  if (!s) {
    s = { id: id(), played_on: playedOn };
    db.sessions.push(s);
    save();
  }
  return s.id;
}

export async function setAttendance({ sessionId, playerId, present }) {
  await wait();
  allowDay(sessionId);
  db.session_players = db.session_players.filter((sp) => !(sp.session_id === sessionId && sp.player_id === playerId));
  if (present) db.session_players.push({ session_id: sessionId, player_id: playerId });
  save();
}

export async function addExpense({ sessionId, description, amount, paidBy }) {
  await wait();
  allowDay(sessionId);
  db.expenses.push({
    id: id(), session_id: sessionId, description, amount, paid_by: paidBy,
    entered_by: db.actingAs, created_at: new Date().toISOString(),
  });
  save();
}

export async function deleteExpense(expenseId) {
  await wait();
  allowDay(db.expenses.find((e) => e.id === expenseId)?.session_id);
  db.expenses = db.expenses.filter((e) => e.id !== expenseId);
  save();
}

export async function getMatches() {
  await wait();
  return [...db.matches]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((m) => ({
      ...m,
      played_on: db.sessions.find((s) => s.id === m.session_id).played_on,
      players: db.match_players.filter((mp) => mp.match_id === m.id).map(({ player_id, team }) => ({ player_id, team })),
    }));
}

export async function recordMatch({ sessionId, type, teamA, teamB, scoreA, scoreB }) {
  await wait();
  allowDay(sessionId);
  const m = {
    id: id(), session_id: sessionId, type, team_a_score: scoreA, team_b_score: scoreB,
    entered_by: db.actingAs, created_at: new Date().toISOString(),
  };
  db.matches.push(m);
  for (const p of teamA) db.match_players.push({ match_id: m.id, player_id: p, team: 'A' });
  for (const p of teamB) db.match_players.push({ match_id: m.id, player_id: p, team: 'B' });
  save();
  return m.id;
}

export async function updateMatch({ matchId, type, teamA, teamB, scoreA, scoreB }) {
  await wait();
  const m = db.matches.find((x) => x.id === matchId);
  if (!m) throw new Error('This game was deleted.');
  allowDay(m.session_id);
  Object.assign(m, {
    type, team_a_score: scoreA, team_b_score: scoreB, edited_by: db.actingAs, edited_at: new Date().toISOString(),
  });
  db.match_players = db.match_players.filter((mp) => mp.match_id !== matchId);
  for (const p of teamA) db.match_players.push({ match_id: matchId, player_id: p, team: 'A' });
  for (const p of teamB) db.match_players.push({ match_id: matchId, player_id: p, team: 'B' });
  save();
}

export async function deleteMatch(matchId) {
  await wait();
  allowDay(db.matches.find((m) => m.id === matchId)?.session_id);
  db.matches = db.matches.filter((m) => m.id !== matchId);
  db.match_players = db.match_players.filter((mp) => mp.match_id !== matchId);
  save();
}

export async function getPayments() {
  await wait();
  return [...db.payments].reverse();
}

export async function addPayment({ from, to, amount }) {
  await wait();
  db.payments.push({ id: id(), from_player: from, to_player: to, amount, paid_on: localDate(), entered_by: db.actingAs });
  save();
}

export async function deletePayment(paymentId) {
  await wait();
  allowAdmin();
  db.payments = db.payments.filter((p) => p.id !== paymentId);
  save();
}

/** Wipes the demo data and starts again from the sample data. */
export function resetDemo() {
  db = seed();
  save();
}
