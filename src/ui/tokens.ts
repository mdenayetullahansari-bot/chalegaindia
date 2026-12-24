/**
 * Chalega Kolkata design tokens.
 *
 * Single source of truth for colour, type, spacing, radii and elevation.
 * Screens should import from '@/ui' rather than hard-coding values.
 *
 * Direction: the Matra brand. Indigo (#1E2A4A) for hero moments, a warm
 * paper background for everyday reading, and one clear accent, terracotta
 * (#C2452D), for action, selected tabs and chips. Turmeric (#F2A93B) is the
 * accent on dark surfaces. Orange is reserved for points and rewards, yellow
 * for streaks. Everything else is neutral, so colour always means something.
 *
 * The keys `teal`, `tealSoft` and `tealBright` keep their old names so
 * screens don't change, but now hold terracotta, its tint and turmeric.
 *
 * Contrast: every text/background pair used by the components below meets
 * WCAG AA (4.5:1) at body size. Terracotta on white is 5.0:1; turmeric is
 * only used on indigo (7:1) or as a fill.
 */

export const palette = {
  midnight: '#1E2A4A',
  midnight2: '#2A3A62',
  midnight3: '#3B4D78',

  tealBright: '#F2A93B',
  teal: '#C2452D',
  tealSoft: '#FBEAE5',

  orangeBright: '#FF8A00',
  orange: '#A85400',
  orangeSoft: '#FFF0DF',

  yellowBright: '#FFD166',
  yellow: '#8A6100',
  yellowSoft: '#FFF6DC',

  limeBright: '#7FE26D',
  green: '#1E7A43',
  greenSoft: '#E6F5EA',

  red: '#B42318',
  redSoft: '#FDECEA',

  blue: '#1D5FA8',
  blueSoft: '#E7F0FA',

  paper: '#F6F4EF',
  white: '#FFFFFF',
  sand: '#EEEBE3',
  line: '#E2DED5',
  lineStrong: '#CFC9BD',

  ink: '#0F1E2C',
  ink2: '#4F5D6B',
  ink3: '#66717D',

  onDark: '#FFFFFF',
  onDark2: '#B9C7D6',

  // Matra brand colours (logo and splash).
  terracotta: '#C2452D',
  indigo: '#1E2A4A',
  indigo2: '#5C6378',
  cream: '#FFF6EA',
  creamLine: '#EFDFC8',
} as const;

export const colors = {
  background: palette.paper,
  surface: palette.white,
  surfaceMuted: palette.sand,
  border: palette.line,
  borderStrong: palette.lineStrong,

  text: palette.ink,
  textMuted: palette.ink2,
  textSubtle: palette.ink3,
  textOnDark: palette.onDark,
  textOnDarkMuted: palette.onDark2,

  primary: palette.teal,
  primarySoft: palette.tealSoft,
  primaryOnDark: palette.tealBright,

  hero: palette.midnight,
  heroRaised: palette.midnight2,

  points: palette.orange,
  pointsSoft: palette.orangeSoft,
  pointsOnDark: palette.orangeBright,

  streak: palette.yellow,
  streakSoft: palette.yellowSoft,
  streakOnDark: palette.yellowBright,

  success: palette.green,
  successSoft: palette.greenSoft,
  warning: palette.yellow,
  warningSoft: palette.yellowSoft,
  danger: palette.red,
  dangerSoft: palette.redSoft,
  info: palette.blue,
  infoSoft: palette.blueSoft,

  // Bottom tab bar, in the Matra brand colours.
  tabBar: palette.cream,
  tabBarBorder: palette.creamLine,
  tabActive: palette.terracotta,
  tabInactive: palette.indigo2,
} as const;

export type Tone =
  | 'neutral'
  | 'primary'
  | 'points'
  | 'streak'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info';

/** Foreground + soft background for each semantic tone. */
export const tones: Record<Tone, { fg: string; bg: string }> = {
  neutral: { fg: palette.ink2, bg: palette.sand },
  primary: { fg: colors.primary, bg: colors.primarySoft },
  points: { fg: colors.points, bg: colors.pointsSoft },
  streak: { fg: colors.streak, bg: colors.streakSoft },
  success: { fg: colors.success, bg: colors.successSoft },
  warning: { fg: colors.warning, bg: colors.warningSoft },
  danger: { fg: colors.danger, bg: colors.dangerSoft },
  info: { fg: colors.info, bg: colors.infoSoft },
};

/** 4-point spacing scale. `gutter` is the horizontal screen padding. */
export const space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
  gutter: 20,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

/**
 * Type scale. System font keeps the bundle light and renders well on
 * low-end Android; weight and size carry the hierarchy.
 */
export const type = {
  display: { fontSize: 32, lineHeight: 38, fontWeight: '800' },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '800' },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  subheading: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' },
  bodyStrong: { fontSize: 15, lineHeight: 22, fontWeight: '600' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  overline: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  metric: { fontSize: 40, lineHeight: 44, fontWeight: '800' },
  metricSm: { fontSize: 22, lineHeight: 26, fontWeight: '800' },
} as const;

export type TypeVariant = keyof typeof type;

/**
 * Elevation is deliberately shallow: a hairline border does most of the
 * work, which is cheaper to render on modest Android hardware.
 */
export const elevation = {
  none: {},
  card: {
    shadowColor: palette.midnight,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  raised: {
    shadowColor: palette.midnight,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
} as const;

/** Minimum touch target (Android guideline is 48dp). */
export const touch = { min: 48 } as const;

export const layout = {
  maxContentWidth: 640,
} as const;
