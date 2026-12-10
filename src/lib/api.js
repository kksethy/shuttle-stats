// Every read and write the app makes goes through this file.
// Components never call Supabase directly, so they don't care whether
// the data comes from Supabase or from the demo store.
import { supabase } from './supabase';
import * as demo from './demoStore';

export const demoMode = !supabase;

const SESSION_COLUMNS =
  'id, played_on, reviewed_by, reviewed_at, session_players(player_id), expenses(id, description, amount, paid_by, entered_by, created_at)';

// Throws so TanStack Query sees the failure (and skips onSuccess).
function check({ data, error }) {
  if (error) {
    // The database refused because of the access rules in schema.sql.
    if (error.code === '42501' || /row-level security/i.test(error.message)) {
      throw new Error('Not allowed: this day is locked or needs an admin.');
    }
    throw new Error(error.message);
  }
  return data;
}

// An update or delete that the access rules filter out changes 0 rows without an error.
function checkChanged(result) {
  const rows = check(result);
  if (!rows?.length) throw new Error('Not allowed: this day is locked or needs an admin.');
}

const toSession = (s) => ({
  id: s.id,
  played_on: s.played_on,
  reviewed_by: s.reviewed_by,
  reviewed_at: s.reviewed_at,
  attendees: s.session_players.map((sp) => sp.player_id),
  expenses: [...s.expenses].sort((a, b) => a.created_at.localeCompare(b.created_at)),
});

const live = {
  /** The signed-in person: { email, isAdmin }. */
  async getMe() {
    const { data } = await supabase.auth.getUser();
    const isAdmin = check(await supabase.rpc('is_admin'));
    return { email: data.user?.email ?? '', isAdmin };
  },

  async getAdmins() {
    return check(await supabase.from('admins').select('email, added_by, added_at').order('email'));
  },

  async addAdmin(email) {
    check(await supabase.from('admins').insert({ email: email.trim().toLowerCase() }));
  },

  async removeAdmin(email) {
    checkChanged(await supabase.from('admins').delete().eq('email', email).select('email'));
  },

  async setDayReviewed({ sessionId, reviewed }) {
    check(await supabase.rpc('set_day_reviewed', { p_session_id: sessionId, p_reviewed: reviewed }));
  },

  async getPlayers() {
    return check(await supabase.from('players').select('id, name, avatar_url, pays_share').order('name'));
  },

  async addPlayer(name) {
    return check(await supabase.from('players').insert({ name }).select('id, name, avatar_url, pays_share').single());
  },

  async renamePlayer({ id, name }) {
    checkChanged(await supabase.from('players').update({ name }).eq('id', id).select('id'));
  },

  async setPaysShare({ id, paysShare }) {
    checkChanged(await supabase.from('players').update({ pays_share: paysShare }).eq('id', id).select('id'));
  },

  /** Court bookings and shuttle boxes bought for many days, newest first. */
  async getBulkCosts() {
    return check(await supabase.from('bulk_costs')
      .select('id, kind, description, amount, paid_by, bought_on, covers_from, covers_to, split_among, entered_by')
      .order('bought_on', { ascending: false }).order('created_at', { ascending: false }));
  },

  async addBulkCost({ kind, description, amount, paidBy, boughtOn, coversFrom, coversTo, splitAmong }) {
    check(await supabase.from('bulk_costs').insert({
      kind, description, amount, paid_by: paidBy, bought_on: boughtOn,
      covers_from: coversFrom || null, covers_to: coversTo || null, split_among: splitAmong,
    }));
  },

  async deleteBulkCost(id) {
    checkChanged(await supabase.from('bulk_costs').delete().eq('id', id).select('id'));
  },

  /** All sessions with attendance and expenses, oldest first. */
  async getSessions() {
    return check(await supabase.from('sessions').select(SESSION_COLUMNS).order('played_on')).map(toSession);
  },

  /** Returns the session id for a day, creating the day if needed. */
  async ensureSession(playedOn) {
    const existing = check(await supabase.from('sessions').select('id').eq('played_on', playedOn).maybeSingle());
    if (existing) return existing.id;
    const { data, error } = await supabase.from('sessions').insert({ played_on: playedOn }).select('id').single();
    if (!error) return data.id;
    // Someone else created the same day a moment ago: use theirs.
    const again = check(await supabase.from('sessions').select('id').eq('played_on', playedOn).single());
    return again.id;
  },

  async setAttendance({ sessionId, playerId, present }) {
    if (present) {
      check(await supabase.from('session_players')
        .upsert({ session_id: sessionId, player_id: playerId }, { ignoreDuplicates: true }));
    } else {
      checkChanged(await supabase.from('session_players').delete()
        .eq('session_id', sessionId).eq('player_id', playerId).select('player_id'));
    }
  },

  async addExpense({ sessionId, description, amount, paidBy }) {
    check(await supabase.from('expenses').insert({ session_id: sessionId, description, amount, paid_by: paidBy }));
  },

  async deleteExpense(id) {
    checkChanged(await supabase.from('expenses').delete().eq('id', id).select('id'));
  },

  /** All matches, newest first, each with its day and players. */
  async getMatches() {
    const rows = check(await supabase
      .from('matches')
      .select('id, session_id, type, team_a_score, team_b_score, entered_by, edited_by, edited_at, created_at, sessions(played_on), match_players(player_id, team)')
      .order('created_at', { ascending: false }));
    return rows.map(({ sessions, match_players, ...m }) => ({ ...m, played_on: sessions.played_on, players: match_players }));
  },

  async recordMatch({ sessionId, type, teamA, teamB, scoreA, scoreB }) {
    return check(await supabase.rpc('record_match', {
      p_session_id: sessionId, p_type: type, p_team_a: teamA, p_team_b: teamB, p_score_a: scoreA, p_score_b: scoreB,
    }));
  },

  async updateMatch({ matchId, type, teamA, teamB, scoreA, scoreB }) {
    check(await supabase.rpc('update_match', {
      p_match_id: matchId, p_type: type, p_team_a: teamA, p_team_b: teamB, p_score_a: scoreA, p_score_b: scoreB,
    }));
  },

  async deleteMatch(id) {
    checkChanged(await supabase.from('matches').delete().eq('id', id).select('id'));
  },

  async getPayments() {
    return check(await supabase.from('payments').select('id, from_player, to_player, amount, paid_on, entered_by')
      .order('created_at', { ascending: false }));
  },

  async addPayment({ from, to, amount }) {
    check(await supabase.from('payments').insert({ from_player: from, to_player: to, amount }));
  },

  async deletePayment(id) {
    checkChanged(await supabase.from('payments').delete().eq('id', id).select('id'));
  },
};

export const api = demoMode ? demo : live;
