/**
 * "Instagram Story", "Facebook Story" and "Snapchat" buttons for one card.
 *
 * The card is rendered off screen (only when this build can photograph it)
 * and photographed when a button is tapped. Each tap opens the other app's
 * own editor, or the share sheet: nothing is posted without the person.
 */
import React, { useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { StoryCard, type StoryCardProps } from '@/components/share/StoryCard';
import { useT } from '@/lib/i18n';
import { cardPicturesAvailable, shareToStory, type StoryTarget } from '@/lib/storyShare';
import { myInviteLink } from '@/lib/weekShare';
import { AppText, Button, space } from '@/ui';

type Props = {
  card: StoryCardProps;
  /** Share sheet text for when the app can't be opened; gets the invite link. */
  fallbackText: (link: string) => string;
  /** Called after a share was opened (story editor or share sheet). */
  onShared?: () => void;
};

const TARGETS: { target: StoryTarget; icon: 'logo-instagram' | 'logo-facebook' | 'logo-snapchat' }[] = [
  { target: 'instagram', icon: 'logo-instagram' },
  { target: 'facebook', icon: 'logo-facebook' },
  { target: 'snapchat', icon: 'logo-snapchat' },
];

export function StoryShareBar({ card, fallbackText, onShared }: Props) {
  const t = useT();
  const s = t.storyShare;
  const cardRef = useRef<View>(null);
  const [busy, setBusy] = useState<StoryTarget | null>(null);
  const [note, setNote] = useState<string | null>(null);

  if (Platform.OS === 'web') return null;

  const labels: Record<StoryTarget, string> = {
    instagram: s.instagram,
    facebook: s.facebook,
    snapchat: s.snapchat,
  };

  const share = async (target: StoryTarget) => {
    setBusy(target);
    setNote(null);
    try {
      const link = await myInviteLink();
      const r = await shareToStory({ target, cardRef, link, fallbackText: fallbackText(link) });
      if (r.via === 'failed') setNote(s.failed);
      else {
        if (r.linkCopied) setNote(target === 'snapchat' ? s.linkCopiedSnap : s.linkCopied);
        onShared?.();
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <View>
      {cardPicturesAvailable() ? (
        // Off screen but laid out, so it can be photographed.
        <View style={styles.offscreen} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View ref={cardRef} collapsable={false}>
            <StoryCard {...card} />
          </View>
        </View>
      ) : null}
      <View style={styles.row}>
        {TARGETS.map(({ target, icon }) => (
          <Button
            key={target}
            label={labels[target]}
            icon={icon}
            variant="secondary"
            size="sm"
            loading={busy === target}
            disabled={busy !== null && busy !== target}
            onPress={() => void share(target)}
            accessibilityHint={s.hint}
          />
        ))}
      </View>
      {note ? (
        <AppText variant="caption" tone="muted" style={styles.note} accessibilityLiveRegion="polite">
          {note}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  offscreen: { position: 'absolute', left: -10000, top: 0 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  note: { marginTop: space.sm },
});
