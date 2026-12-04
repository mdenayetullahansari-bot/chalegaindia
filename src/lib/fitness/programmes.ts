/**
 * Fitness programmes (Milestone 7): fixed multi-week plans with no equipment.
 *
 * Content only, no app imports, so it can be unit-tested. Progress lives in
 * src/lib/fitness/progress.ts and is saved on the phone.
 *
 * Built on the WHO and NHS adult activity guidance: about 150 minutes of
 * moderate activity a week (brisk walking counts), and muscle-strengthening
 * activity on 2 or more days a week, starting low and building up slowly.
 * General guidance for adults, not a medical plan. A clinician or
 * physiotherapist should review the content before a wide release.
 */

export type ProgrammeKey = 'walk-4wk' | 'strength-4wk' | 'steady-3wk';

export type MoveKey =
  | 'march'
  | 'wallPushUp'
  | 'sitToStand'
  | 'calfRaise'
  | 'bridge'
  | 'sideLegRaise'
  | 'seatedMarch'
  | 'legExtension'
  | 'sideStep'
  | 'heelToToe'
  | 'ankleCircles'
  | 'shoulderRolls'
  | 'slowBreaths';

export type Move = {
  title: string;
  how: string;
  /** An easier way, for anyone who finds the move hard. */
  easier?: string;
  /** Ionicons name. */
  icon: string;
};

export type Step = { move: MoveKey | 'rest'; seconds: number };

export type Session = {
  /** e.g. "strength-4wk-w2s3". */
  id: string;
  week: number;
  /** 1-based number within the week. */
  number: number;
  title: string;
  kind: 'walk' | 'routine';
  /** Walk length, or the routine's total time rounded up. */
  minutes: number;
  /** Routine steps in order (routines only). */
  steps: Step[];
};

export type Source = { name: string; url: string };

export type Programme = {
  key: ProgrammeKey;
  title: string;
  subtitle: string;
  level: string;
  icon: string;
  tone: 'primary' | 'warning' | 'info' | 'success';
  weeks: number;
  perWeek: number;
  about: string;
  /** One line on who it suits. */
  forWho: string;
  tips: string[];
  sessions: Session[];
  sources: Source[];
};

export const MOVES: Record<MoveKey, Move> = {
  march: {
    title: 'March on the spot',
    how: 'Lift your knees one at a time and swing your arms. Keep a steady pace.',
    easier: 'Hold the back of a chair and lift your knees a little lower.',
    icon: 'walk',
  },
  wallPushUp: {
    title: 'Wall push-ups',
    how: 'Hands flat on a wall at shoulder height. Bend your elbows to bring your chest towards the wall, then push back.',
    easier: 'Stand closer to the wall.',
    icon: 'hand-left',
  },
  sitToStand: {
    title: 'Sit to stand',
    how: 'Sit near the front of a sturdy chair, feet flat. Lean forward slightly and stand up, then sit down slowly.',
    easier: 'Push up with your hands on your thighs or the chair arms.',
    icon: 'swap-vertical',
  },
  calfRaise: {
    title: 'Calf raises',
    how: 'Hold the back of a chair. Rise up onto your toes, pause, then lower your heels slowly.',
    easier: 'Rise only a little way.',
    icon: 'arrow-up',
  },
  bridge: {
    title: 'Bridge',
    how: 'Lie on your back on a mat or bed, knees bent, feet flat. Lift your hips, hold for a moment, then lower slowly.',
    easier: 'Lift your hips only a little way.',
    icon: 'remove',
  },
  sideLegRaise: {
    title: 'Side leg raises',
    how: 'Hold the back of a chair. Lift one leg out to the side, keeping your back straight, then lower. Swap legs halfway.',
    easier: 'Make the lift smaller.',
    icon: 'git-branch',
  },
  seatedMarch: {
    title: 'Seated march',
    how: 'Sit tall on a chair. Lift one knee, then the other, as if marching. Swing your arms if you can.',
    icon: 'walk',
  },
  legExtension: {
    title: 'Seated leg straightening',
    how: 'Sit tall. Straighten one leg out in front, hold for a moment, then lower. Swap legs halfway.',
    easier: 'Straighten your leg only part of the way.',
    icon: 'arrow-forward',
  },
  sideStep: {
    title: 'Side steps',
    how: 'Hold a kitchen counter or the back of a chair. Take small steps sideways and back again.',
    icon: 'swap-horizontal',
  },
  heelToToe: {
    title: 'Heel-to-toe stand',
    how: 'Holding a counter, stand with one foot in front of the other, heel touching toes. Look ahead. Swap feet halfway.',
    easier: 'Keep your feet slightly apart.',
    icon: 'footsteps',
  },
  ankleCircles: {
    title: 'Ankle circles',
    how: 'Sitting, lift one foot and circle the ankle slowly each way. Swap feet halfway.',
    icon: 'sync',
  },
  shoulderRolls: {
    title: 'Shoulder rolls',
    how: 'Roll your shoulders slowly up, back and down. Keep breathing.',
    icon: 'refresh',
  },
  slowBreaths: {
    title: 'Slow breaths',
    how: 'Sit or stand comfortably. Breathe in through your nose, and out slowly through your mouth.',
    icon: 'leaf',
  },
};

const WHO: Source = {
  name: 'World Health Organization – Physical activity',
  url: 'https://www.who.int/news-room/fact-sheets/detail/physical-activity',
};
const NHS_ADULTS: Source = {
  name: 'NHS – Physical activity guidelines for adults',
  url: 'https://www.nhs.uk/live-well/exercise/physical-activity-guidelines-for-adults-aged-19-to-64/',
};
const NHS_OLDER: Source = {
  name: 'NHS – Physical activity guidelines for older adults',
  url: 'https://www.nhs.uk/live-well/exercise/physical-activity-guidelines-older-adults/',
};
const NHS_STRENGTH: Source = {
  name: 'NHS – Strength exercises',
  url: 'https://www.nhs.uk/live-well/exercise/strength-exercises/',
};
const NHS_BALANCE: Source = {
  name: 'NHS – Balance exercises',
  url: 'https://www.nhs.uk/live-well/exercise/balance-exercises/',
};
const NHS_SITTING: Source = {
  name: 'NHS – Sitting exercises',
  url: 'https://www.nhs.uk/live-well/exercise/sitting-exercises/',
};

/** Routine: warm-up, `rounds` of the moves with rests, cool-down. */
function routine(moves: MoveKey[], work: number, rest: number, rounds: number, warmUp: MoveKey): Step[] {
  const steps: Step[] = [{ move: warmUp, seconds: 60 }];
  for (let r = 0; r < rounds; r++) {
    for (const m of moves) {
      steps.push({ move: m, seconds: work });
      steps.push({ move: 'rest', seconds: rest });
    }
  }
  steps.pop(); // no rest right before the cool-down
  steps.push({ move: 'shoulderRolls', seconds: 30 }, { move: 'slowBreaths', seconds: 60 });
  return steps;
}

export const stepsSeconds = (steps: Step[]) => steps.reduce((s, x) => s + x.seconds, 0);

function build(
  key: ProgrammeKey,
  weeks: { perWeek: number; make: (week: number, n: number) => Omit<Session, 'id' | 'week' | 'number'> }[],
): Session[] {
  return weeks.flatMap((w, wi) =>
    Array.from({ length: w.perWeek }, (_, i) => ({
      id: `${key}-w${wi + 1}s${i + 1}`,
      week: wi + 1,
      number: i + 1,
      ...w.make(wi + 1, i + 1),
    })),
  );
}

/* Walk more in 4 weeks ------------------------------------------------- */

const WALK_MINUTES = [10, 15, 20, 30];
const walkSessions = build(
  'walk-4wk',
  WALK_MINUTES.map((minutes) => ({
    perWeek: 5,
    make: () => ({ title: `Brisk walk, ${minutes} minutes`, kind: 'walk' as const, minutes, steps: [] }),
  })),
);

/* Home strength in 4 weeks --------------------------------------------- */

const STRENGTH_MOVES: MoveKey[] = ['wallPushUp', 'sitToStand', 'calfRaise', 'bridge', 'sideLegRaise'];
const STRENGTH_WEEKS: { work: number; rest: number; rounds: number }[] = [
  { work: 30, rest: 30, rounds: 1 },
  { work: 30, rest: 20, rounds: 2 },
  { work: 40, rest: 20, rounds: 2 },
  { work: 45, rest: 15, rounds: 3 },
];
const strengthSessions = build(
  'strength-4wk',
  STRENGTH_WEEKS.map(({ work, rest, rounds }) => ({
    perWeek: 3,
    make: () => {
      const steps = routine(STRENGTH_MOVES, work, rest, rounds, 'march');
      return {
        title: rounds === 1 ? 'Strength routine' : `Strength routine, ${rounds} rounds`,
        kind: 'routine' as const,
        minutes: Math.ceil(stepsSeconds(steps) / 60),
        steps,
      };
    },
  })),
);

/* Steady and strong in 3 weeks (seated and balance) -------------------- */

const STEADY_A: MoveKey[] = ['seatedMarch', 'legExtension', 'sitToStand', 'ankleCircles'];
const STEADY_B: MoveKey[] = ['calfRaise', 'sideStep', 'heelToToe', 'sitToStand'];
const STEADY_WEEKS: { work: number; rest: number; rounds: number }[] = [
  { work: 30, rest: 30, rounds: 1 },
  { work: 40, rest: 30, rounds: 1 },
  { work: 40, rest: 20, rounds: 2 },
];
const steadySessions = build(
  'steady-3wk',
  STEADY_WEEKS.map(({ work, rest, rounds }) => ({
    perWeek: 4,
    make: (_week: number, n: number) => {
      const seated = n % 2 === 1;
      const steps = routine(seated ? STEADY_A : STEADY_B, work, rest, rounds, seated ? 'seatedMarch' : 'march');
      return {
        title: seated ? 'Seated strength' : 'Balance with support',
        kind: 'routine' as const,
        minutes: Math.ceil(stepsSeconds(steps) / 60),
        steps,
      };
    },
  })),
);

export const PROGRAMMES: Programme[] = [
  {
    key: 'walk-4wk',
    title: 'Walk more in 4 weeks',
    subtitle: '5 walks a week, from 10 to 30 minutes',
    level: 'Beginner',
    icon: 'walk',
    tone: 'primary',
    weeks: 4,
    perWeek: 5,
    about:
      'Build up to 150 minutes of brisk walking a week, the amount WHO recommends for adults. Each week the walks get a little longer.',
    forWho: 'Anyone who can walk comfortably and wants to be more active.',
    tips: [
      'Brisk means you can still talk, but not sing.',
      'Split a walk into two shorter ones if that’s easier.',
      'Walk early or late on hot days, and carry water.',
    ],
    sessions: walkSessions,
    sources: [WHO, NHS_ADULTS],
  },
  {
    key: 'strength-4wk',
    title: 'Home strength in 4 weeks',
    subtitle: '3 short routines a week with a chair and a wall',
    level: 'Beginner',
    icon: 'barbell',
    tone: 'warning',
    weeks: 4,
    perWeek: 3,
    about:
      'Strength exercises on 2 or more days a week help muscles, bones and balance. These use your own body weight, a sturdy chair and a wall.',
    forWho: 'Adults who are new to strength exercises.',
    tips: [
      'Move slowly and keep breathing. Don’t hold your breath.',
      'Leave a day between routines so your muscles can recover.',
      'Some muscle tiredness the next day is normal. Pain is not: stop that move.',
    ],
    sessions: strengthSessions,
    sources: [WHO, NHS_STRENGTH],
  },
  {
    key: 'steady-3wk',
    title: 'Steady and strong in 3 weeks',
    subtitle: '4 gentle routines a week, seated and with support',
    level: 'Gentle',
    icon: 'body',
    tone: 'info',
    weeks: 3,
    perWeek: 4,
    about:
      'Seated strength and balance exercises, always with a chair or counter to hold. Good balance helps prevent falls.',
    forWho: 'Older adults, or anyone getting back to activity.',
    tips: [
      'Use a sturdy chair without wheels, and keep a counter or wall within reach.',
      'Wear flat shoes with a good grip, or bare feet on a non-slip floor.',
      'Have someone nearby the first few times if your balance is unsteady.',
    ],
    sessions: steadySessions,
    sources: [NHS_OLDER, NHS_SITTING, NHS_BALANCE],
  },
];

export const programmeByKey = (key: string): Programme | undefined => PROGRAMMES.find((p) => p.key === key);

export const sessionById = (programme: Programme, id: string): Session | undefined =>
  programme.sessions.find((s) => s.id === id);

/** Check before starting. Any "yes" means: talk to a doctor first. */
export const BEFORE_YOU_START = [
  'A doctor has said you have a heart condition, or should only exercise with medical advice.',
  'You get chest pain, or feel faint or dizzy, when you are active.',
  'You have a bone, joint or back problem that activity could make worse.',
  'You are pregnant, or recently had surgery or an illness.',
];

/** Stop at once and get help. */
export const STOP_SIGNS = [
  'Pain, pressure or tightness in the chest, arm, neck or jaw',
  'Feeling faint, dizzy or very short of breath',
  'A racing or uneven heartbeat',
  'Sharp pain in a joint or muscle',
];
