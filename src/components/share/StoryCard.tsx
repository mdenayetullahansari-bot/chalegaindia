/**
 * The picture card for Stories: a fixed 9:16 card that is photographed
 * (react-native-view-shot) and handed to Instagram, Facebook or Snapchat.
 *
 * Steps, streaks and finished programmes only: never health data.
 * Font scaling is off so the card always fits its fixed size.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { STORY_BOTTOM_COLOR, STORY_CARD, STORY_TOP_COLOR } from '@/lib/storyShare';
import { palette } from '@/ui';
import { DigitText as Text } from '@/ui/DigitText';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export type StoryCardProps = {
  /** Small line at the top, e.g. "My walking week". */
  kicker: string;
  /** The big number or word. */
  big?: string;
  /** A big icon instead of (or above) the number. */
  icon?: IconName;
  /** Under the big number, e.g. "steps". */
  label: string;
  /** Up to three short lines. */
  lines?: string[];
  /** Seven daily step counts, oldest first, drawn as bars. */
  bars?: number[];
  /** "Walk with me on Chalega Kolkata". */
  footer: string;
};

const SITE = 'chalegaindia.vercel.app';

export function StoryCard({ kicker, big, icon, label, lines, bars, footer }: StoryCardProps) {
  const max = Math.max(1, ...(bars ?? []));
  return (
    <View style={styles.card}>
      <View style={styles.glow} />
      <View style={styles.brandRow}>
        <Ionicons name="walk" size={20} color={palette.tealBright} />
        <Text allowFontScaling={false} style={styles.brand}>
          Chalega Kolkata
        </Text>
      </View>

      <View style={styles.middle}>
        <Text allowFontScaling={false} style={styles.kicker}>
          {kicker}
        </Text>
        {icon ? <Ionicons name={icon} size={88} color={palette.yellowBright} style={styles.icon} /> : null}
        {big ? (
          <Text allowFontScaling={false} style={styles.big} numberOfLines={1} adjustsFontSizeToFit>
            {big}
          </Text>
        ) : null}
        <Text allowFontScaling={false} style={styles.label}>
          {label}
        </Text>

        {bars && bars.length > 0 ? (
          <View style={styles.bars}>
            {bars.map((s, i) => (
              <View key={i} style={styles.barTrack}>
                <View
                  style={[
                    styles.bar,
                    { height: `${s > 0 ? Math.max((s / max) * 100, 8) : 3}%` },
                  ]}
                />
              </View>
            ))}
          </View>
        ) : null}

        {lines?.map((line) => (
          <Text key={line} allowFontScaling={false} style={styles.line}>
            {line}
          </Text>
        ))}
      </View>

      <View style={styles.footer}>
        <Text allowFontScaling={false} style={styles.footerText}>
          {footer}
        </Text>
        <Text allowFontScaling={false} style={styles.site}>
          {SITE}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: STORY_CARD.width,
    height: STORY_CARD.height,
    backgroundColor: STORY_TOP_COLOR,
    paddingHorizontal: 28,
    paddingTop: 36,
    paddingBottom: 40,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  glow: {
    position: 'absolute',
    left: -80,
    right: -80,
    bottom: -120,
    height: 340,
    borderRadius: 200,
    backgroundColor: STORY_BOTTOM_COLOR,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brand: { color: palette.onDark, fontSize: 18, fontWeight: '700' },
  middle: { alignItems: 'center' },
  kicker: {
    color: palette.tealBright,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  icon: { marginVertical: 8 },
  big: {
    color: palette.white,
    fontSize: 76,
    fontWeight: '800',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  label: { color: palette.onDark, fontSize: 22, fontWeight: '600', textAlign: 'center' },
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    height: 110,
    marginTop: 28,
    marginBottom: 20,
  },
  barTrack: { width: 22, height: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 6, backgroundColor: palette.limeBright },
  line: { color: palette.onDark2, fontSize: 17, textAlign: 'center', marginTop: 6 },
  footer: { alignItems: 'center' },
  footerText: { color: palette.white, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  site: { color: palette.onDark2, fontSize: 15, marginTop: 4 },
});
