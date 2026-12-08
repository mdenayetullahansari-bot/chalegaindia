import React from 'react';
import { StyleSheet, View } from 'react-native';

import { LAST_UPDATED, LEGAL_CONTACT, LegalSection } from '@/lib/legal';
import { useT } from '@/lib/i18n';
import { AppText, Card, Screen, ScreenHeader, space } from '@/ui';

/**
 * Shows the privacy policy or terms. Readable signed out, and on the web.
 * The policy text itself stays in English (it needs legal review before it is
 * translated); other languages show a note that the English version applies.
 */
export function LegalDocument({
  title,
  subtitle,
  sections,
}: {
  title: string;
  subtitle: string;
  sections: LegalSection[];
}) {
  const w = useT().legal;
  const missingContact = !LEGAL_CONTACT.operator || !LEGAL_CONTACT.email;

  return (
    <Screen
      edges={['top', 'bottom']}
      header={<ScreenHeader title={title} subtitle={subtitle} fallbackHref="/more" />}
    >
      {missingContact && __DEV__ ? (
        <AppText variant="caption" tone="danger" style={styles.mb12}>
          Developer note: fill in LEGAL_CONTACT in src/lib/legal.ts before release.
        </AppText>
      ) : null}

      {w.englishOnly ? (
        <Card variant="muted" style={styles.mb12}>
          <AppText variant="caption" tone="muted">
            {w.englishOnly}
          </AppText>
        </Card>
      ) : null}

      {sections.map((section) => (
        <Card key={section.title} style={styles.mb12}>
          <AppText variant="bodyStrong" accessibilityRole="header">
            {section.title}
          </AppText>
          {section.body.map((paragraph, i) =>
            paragraph.startsWith('• ') ? (
              <View key={i} style={styles.bullet}>
                <AppText variant="body" tone="muted">
                  •
                </AppText>
                <AppText variant="body" tone="muted" style={styles.flex}>
                  {paragraph.slice(2)}
                </AppText>
              </View>
            ) : (
              <AppText key={i} variant="body" tone="muted" style={styles.mt8}>
                {paragraph}
              </AppText>
            ),
          )}
        </Card>
      ))}

      <AppText variant="caption" tone="subtle" align="center" style={styles.footer}>
        {w.lastUpdated(LAST_UPDATED)}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bullet: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  mt8: { marginTop: space.sm },
  mb12: { marginBottom: space.md },
  footer: { marginTop: space.lg },
});
