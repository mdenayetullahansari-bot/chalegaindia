/**
 * Group challenges for clubs, schools, colleges and companies. Needs
 * supabase/migrations/20261222170000_group_challenges.sql.
 */
import { supabase } from '@/lib/supabase';

export type GroupKind = 'club' | 'school' | 'college' | 'company' | 'other';
export const GROUP_KINDS: GroupKind[] = ['club', 'school', 'college', 'company', 'other'];

export type WalkGroup = {
  id: string;
  name: string;
  kind: GroupKind;
  joinCode: string;
  teams: string[];
  myTeam: string | null;
  isOrganiser: boolean;
  members: number;
  liveChallenges: number;
};

export type GroupChallenge = { id: string; title: string; startsOn: string; endsOn: string };

export type BoardRow = {
  kind: 'person' | 'team';
  rank: number;
  label: string;
  team: string | null;
  members: number;
  steps: number;
  averageDaily: number;
  isMe: boolean;
};

const text = (v: unknown) => (typeof v === 'string' ? v : '');

export async function listMyGroups(): Promise<WalkGroup[]> {
  const { data, error } = await supabase.rpc('list_my_walk_groups');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    id: text(r.id),
    name: text(r.name),
    kind: (GROUP_KINDS.includes(r.kind as GroupKind) ? r.kind : 'other') as GroupKind,
    joinCode: text(r.join_code),
    teams: Array.isArray(r.teams) ? (r.teams as unknown[]).map(String) : [],
    myTeam: r.my_team ? text(r.my_team) : null,
    isOrganiser: r.is_organiser === true,
    members: Number(r.members) || 0,
    liveChallenges: Number(r.live_challenges) || 0,
  }));
}

export async function createGroup(name: string, kind: GroupKind, teams: string[]): Promise<string> {
  const { data, error } = await supabase.rpc('create_walk_group', { p_name: name, p_kind: kind, p_teams: teams });
  if (error) throw error;
  return text(data);
}

export async function joinGroup(code: string, team: string | null): Promise<string> {
  const { data, error } = await supabase.rpc('join_walk_group', { p_code: code, p_team: team });
  if (error) throw error;
  return text(data);
}

export async function leaveGroup(id: string): Promise<void> {
  const { error } = await supabase.rpc('leave_walk_group', { p_group_id: id });
  if (error) throw error;
}

export async function listGroupChallenges(groupId: string): Promise<GroupChallenge[]> {
  const { data, error } = await supabase.rpc('list_walk_group_challenges', { p_group_id: groupId });
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    id: text(r.id),
    title: text(r.title),
    startsOn: text(r.starts_on),
    endsOn: text(r.ends_on),
  }));
}

export async function createGroupChallenge(groupId: string, title: string, startsOn: string, endsOn: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_walk_group_challenge', {
    p_group_id: groupId,
    p_title: title,
    p_starts_on: startsOn,
    p_ends_on: endsOn,
  });
  if (error) throw error;
  return text(data);
}

export async function getGroupBoard(challengeId: string): Promise<BoardRow[]> {
  const { data, error } = await supabase.rpc('get_walk_group_board', { p_challenge_id: challengeId });
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    kind: r.kind === 'team' ? 'team' : 'person',
    rank: Number(r.rank) || 0,
    label: text(r.label),
    team: r.team ? text(r.team) : null,
    members: Number(r.members) || 0,
    steps: Number(r.steps) || 0,
    averageDaily: Number(r.average_daily) || 0,
    isMe: r.is_me === true,
  }));
}
