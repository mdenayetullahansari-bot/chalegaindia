/**
 * Progress through a fitness programme. Pure functions, no app imports, so
 * they can be unit-tested; src/services/fitnessProgressService.ts saves the
 * state on the phone.
 *
 * Rules
 * - One programme at a time. Starting another replaces the current one.
 * - Sessions are done in order: the next session is the first one not done.
 * - At most one session a day (Kolkata date), so nobody does a week in a day.
 * - Finishing the last session moves the programme to `finished` and clears
 *   the active one.
 * - Dates are "YYYY-MM-DD" strings in Kolkata time, passed in by the caller.
 */
import type { Programme, ProgrammeKey, Session } from './programmes';

export type ActiveProgramme = {
  key: ProgrammeKey;
  startedOn: string;
  /** Session id → date it was done. */
  done: Record<string, string>;
};

export type FitnessState = {
  active: ActiveProgramme | null;
  finished: { key: ProgrammeKey; startedOn: string; finishedOn: string }[];
};

export const EMPTY_STATE: FitnessState = { active: null, finished: [] };

/** Keep only the last few finished programmes. */
export const KEEP_FINISHED = 20;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Parses saved state, dropping anything that doesn't fit. */
export function parseState(raw: unknown, isKey: (k: string) => boolean): FitnessState {
  if (!raw || typeof raw !== 'object') return EMPTY_STATE;
  const r = raw as Record<string, unknown>;
  let active: ActiveProgramme | null = null;
  const a = r.active as Record<string, unknown> | null | undefined;
  if (a && typeof a === 'object' && typeof a.key === 'string' && isKey(a.key) && typeof a.startedOn === 'string' && DATE.test(a.startedOn)) {
    const done: Record<string, string> = {};
    if (a.done && typeof a.done === 'object') {
      for (const [id, d] of Object.entries(a.done as Record<string, unknown>)) {
        if (typeof d === 'string' && DATE.test(d)) done[id] = d;
      }
    }
    active = { key: a.key as ProgrammeKey, startedOn: a.startedOn, done };
  }
  const finished = Array.isArray(r.finished)
    ? (r.finished as unknown[]).filter(
        (f): f is FitnessState['finished'][number] =>
          !!f &&
          typeof f === 'object' &&
          typeof (f as Record<string, unknown>).key === 'string' &&
          isKey((f as Record<string, unknown>).key as string) &&
          DATE.test(String((f as Record<string, unknown>).startedOn)) &&
          DATE.test(String((f as Record<string, unknown>).finishedOn)),
      )
    : [];
  return { active, finished: finished.slice(-KEEP_FINISHED) };
}

export function startProgramme(state: FitnessState, key: ProgrammeKey, today: string): FitnessState {
  return { ...state, active: { key, startedOn: today, done: {} } };
}

export function stopProgramme(state: FitnessState): FitnessState {
  return { ...state, active: null };
}

/** Sessions done, counting only ones that belong to the programme. */
export function doneCount(programme: Programme, active: ActiveProgramme): number {
  return programme.sessions.filter((s) => active.done[s.id]).length;
}

export function nextSession(programme: Programme, active: ActiveProgramme): Session | null {
  return programme.sessions.find((s) => !active.done[s.id]) ?? null;
}

export const doneToday = (active: ActiveProgramme, today: string) =>
  Object.values(active.done).some((d) => d === today);

export type CompleteResult =
  | { ok: true; state: FitnessState; finishedProgramme: boolean }
  | { ok: false; reason: string; code: 'notStarted' | 'finished' | 'order' | 'today' };

/** Marks the next session done today. */
export function completeSession(
  state: FitnessState,
  programme: Programme,
  sessionId: string,
  today: string,
): CompleteResult {
  const active = state.active;
  if (!active || active.key !== programme.key) return { ok: false, code: 'notStarted', reason: 'Start this programme first.' };
  const next = nextSession(programme, active);
  if (!next) return { ok: false, code: 'finished', reason: 'You’ve already finished this programme.' };
  if (next.id !== sessionId) return { ok: false, code: 'order', reason: 'Do the sessions in order.' };
  if (doneToday(active, today)) return { ok: false, code: 'today', reason: 'You’ve done today’s session. The next one is ready tomorrow.' };

  const done = { ...active.done, [sessionId]: today };
  const updated: ActiveProgramme = { ...active, done };
  if (nextSession(programme, updated)) {
    return { ok: true, state: { ...state, active: updated }, finishedProgramme: false };
  }
  return {
    ok: true,
    finishedProgramme: true,
    state: {
      active: null,
      finished: [...state.finished, { key: programme.key, startedOn: active.startedOn, finishedOn: today }].slice(-KEEP_FINISHED),
    },
  };
}

/** "Week 2 of 4 · session 1 of 3". */
export function sessionLabel(programme: Programme, s: Session): string {
  return `Week ${s.week} of ${programme.weeks} · session ${s.number} of ${programme.perWeek}`;
}
