/** More → Language: English, বাংলা or हिन्दी (launch item 2). Saved on this phone. */
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Language, setLanguage, useLanguage, useT } from '@/lib/i18n';
import { restoreAllReminders } from '@/lib/reminders';
import { AppText, Card, RadioOption, Screen, ScreenHeader, space } from '@/ui';

/** Scheduled reminders keep the text they were made with, so make them again. */
const choose = async (next: Language) => {
  await setLanguage(next);
  void restoreAllReminders();
};

export default function LanguageScreen() {
  const t = useT();
  const language = useLanguage();

  return (
    <Screen edges={['top', 'bottom']} header={<ScreenHeader title={t.language.title} fallbackHref="/more" />}>
      <Card>
        <AppText tone="muted">{t.language.intro}</AppText>
        <View style={styles.options}>
          <RadioOption title={t.language.bengali} selected={language === 'bn'} onPress={() => choose('bn')} />
          <RadioOption title={t.language.hindi} selected={language === 'hi'} onPress={() => choose('hi')} />
          <RadioOption title={t.language.english} selected={language === 'en'} onPress={() => choose('en')} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  options: { gap: space.sm, marginTop: space.lg },
});
