/**
 * Fitness programme text in the app language. English lives in
 * src/lib/fitness/programmes.ts; Bengali and Hindi come from the `fitness`
 * section of src/lib/i18n, falling back to English for anything missing.
 */
import type { Strings } from '@/lib/i18n';
import { BEFORE_YOU_START, MOVES, STOP_SIGNS, type MoveKey, type Programme, type Session } from '@/lib/fitness/programmes';

type FitnessText = Strings['fitness'];

export function programmeText(p: Programme, w: FitnessText) {
  const t = w.programmes[p.key];
  return {
    title: t?.title ?? p.title,
    subtitle: t?.subtitle ?? p.subtitle,
    level: t?.level ?? p.level,
    about: t?.about ?? p.about,
    forWho: t?.forWho ?? p.forWho,
    tips: t?.tips?.length === p.tips.length ? t.tips : p.tips,
  };
}

export function moveText(key: MoveKey, w: FitnessText) {
  const m = MOVES[key];
  const t = w.moves[key];
  return { title: t?.title ?? m.title, how: t?.how ?? m.how, easier: m.easier ? (t?.easier ?? m.easier) : undefined };
}

/** Session titles are built in programmes.ts from a few fixed patterns. */
export function sessionTitle(s: Session, w: FitnessText): string {
  const walk = /^Brisk walk, (\d+) minutes$/.exec(s.title);
  if (walk) return w.walkTitle(Number(walk[1]));
  if (s.title === 'Strength routine') return w.strengthTitle(1);
  const rounds = /^Strength routine, (\d+) rounds$/.exec(s.title);
  if (rounds) return w.strengthTitle(Number(rounds[1]));
  if (s.title === 'Seated strength') return w.seatedStrength;
  if (s.title === 'Balance with support') return w.balanceSupport;
  return s.title;
}

export const sessionLabelText = (p: Programme, s: Session, w: FitnessText) =>
  w.sessionLabel(s.week, p.weeks, s.number, p.perWeek);

export const beforeYouStart = (w: FitnessText) =>
  w.beforeYouStart.length === BEFORE_YOU_START.length ? w.beforeYouStart : BEFORE_YOU_START;

export const stopSigns = (w: FitnessText) => (w.stopSigns.length === STOP_SIGNS.length ? w.stopSigns : STOP_SIGNS);
