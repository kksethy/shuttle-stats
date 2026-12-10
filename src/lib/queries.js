// TanStack Query hooks shared by the screens. Each query key is one cache entry;
// a mutation invalidates the keys it changed, so every screen showing them refetches.
import { useEffect, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, demoMode } from './api';
import { supabase } from './supabase';

export const usePlayers = () => useQuery({ queryKey: ['players'], queryFn: api.getPlayers });
export const useSessions = () => useQuery({ queryKey: ['sessions'], queryFn: api.getSessions });
export const useMatches = () => useQuery({ queryKey: ['matches'], queryFn: api.getMatches });
export const usePayments = () => useQuery({ queryKey: ['payments'], queryFn: api.getPayments });
export const useBulkCosts = () => useQuery({ queryKey: ['bulk'], queryFn: api.getBulkCosts });
export const useMe = () => useQuery({ queryKey: ['me'], queryFn: api.getMe });
export const useAdmins = () => useQuery({ queryKey: ['admins'], queryFn: api.getAdmins });

/**
 * What the signed-in person may change on a day. The database enforces the same
 * rules; this only decides which buttons to show.
 */
export function useDayAccess(session) {
  const { data: me } = useMe();
  const isAdmin = Boolean(me?.isAdmin);
  const locked = Boolean(session?.reviewed_at);
  return { isAdmin, locked, canEdit: !locked || isAdmin };
}

/** 'kiran@gmail.com' → 'kiran', for showing who entered something. */
export const shortEmail = (email) => (email ? email.split('@')[0] : 'someone');

/** id → name, for showing names next to ids. */
export function usePlayerNames() {
  const { data: players = [] } = usePlayers();
  return useMemo(() => {
    const map = new Map(players.map((p) => [p.id, p.name]));
    return (playerId) => map.get(playerId) ?? '?';
  }, [players]);
}

/** Ids of players who are left out of cost splits. */
export function useExempt() {
  const { data: players = [] } = usePlayers();
  return useMemo(() => new Set(players.filter((p) => p.pays_share === false).map((p) => p.id)), [players]);
}

/** A mutation that refreshes the given cache keys after it succeeds. */
export function useSave(mutationFn, keys, options = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    ...options,
    onSuccess: (...args) => {
      options.onSuccess?.(...args);
      for (const key of keys) queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
}

/**
 * Marks a player present or absent, updating the screen before the server answers
 * and rolling back if the save fails (an optimistic update).
 */
export function useAttendance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ playedOn, playerId, present }) => {
      const sessionId = await api.ensureSession(playedOn);
      await api.setAttendance({ sessionId, playerId, present });
    },
    onMutate: async ({ playedOn, playerId, present }) => {
      await queryClient.cancelQueries({ queryKey: ['sessions'] });
      const previous = queryClient.getQueryData(['sessions']);
      queryClient.setQueryData(['sessions'], (old = []) => {
        const exists = old.some((s) => s.played_on === playedOn);
        const list = exists ? old : [...old, { id: 'temp', played_on: playedOn, attendees: [], expenses: [] }];
        return list.map((s) => (s.played_on !== playedOn ? s : {
          ...s,
          attendees: present ? [...new Set([...s.attendees, playerId])] : s.attendees.filter((a) => a !== playerId),
        }));
      });
      return { previous };
    },
    onError: (_err, _vars, context) => queryClient.setQueryData(['sessions'], context.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['sessions'] }),
  });
}

/**
 * Supabase Realtime: when anyone changes a table, refetch what depends on it,
 * so scores entered on one phone appear on everyone's.
 */
const TABLE_KEYS = {
  players: ['players'],
  sessions: ['sessions', 'matches'],
  session_players: ['sessions'],
  expenses: ['sessions'],
  bulk_costs: ['bulk'],
  matches: ['matches'],
  match_players: ['matches'],
  payments: ['payments'],
  admins: ['admins', 'me'],
};

export function useRealtime(enabled) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (demoMode || !enabled) return undefined;
    const channel = supabase.channel('shuttle-stats');
    for (const [table, keys] of Object.entries(TABLE_KEYS)) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        for (const key of keys) queryClient.invalidateQueries({ queryKey: [key] });
      });
    }
    channel.subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [enabled, queryClient]);
}
