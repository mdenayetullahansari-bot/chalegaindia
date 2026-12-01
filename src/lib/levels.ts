/**
 * Chalega levels. One source of truth for every screen that shows a level
 * (Rewards, Walk). Thresholds match the reward milestones (500, 1,000, 2,500).
 */
export const LEVELS = [
  { level: 1, name: 'New Walker', start: 0 },
  { level: 2, name: 'Active Walker', start: 500 },
  { level: 3, name: 'Healthy Walker', start: 1000 },
  { level: 4, name: 'Chalega Pro', start: 2500 },
  { level: 5, name: 'Chalega Champion', start: 5000 },
] as const;

export const MAX_LEVEL = LEVELS.length;

export type LevelInfo = {
  level: number;
  name: string;
  /** 0–1 progress towards the next level (1 at the top level). */
  progress: number;
  /** Points still needed for the next level (0 at the top level). */
  pointsToNext: number;
  isMax: boolean;
};

export function getLevel(rawPoints: number | null | undefined): LevelInfo {
  const points = Math.max(0, Math.round(Number(rawPoints) || 0));

  let index = 0;
  for (let i = LEVELS.length - 1; i >= 0; i -= 1) {
    if (points >= LEVELS[i].start) {
      index = i;
      break;
    }
  }

  const current = LEVELS[index];
  const next = LEVELS[index + 1];

  if (!next) {
    return { level: current.level, name: current.name, progress: 1, pointsToNext: 0, isMax: true };
  }

  return {
    level: current.level,
    name: current.name,
    progress: Math.min(Math.max((points - current.start) / (next.start - current.start), 0), 1),
    pointsToNext: Math.max(next.start - points, 0),
    isMax: false,
  };
}
