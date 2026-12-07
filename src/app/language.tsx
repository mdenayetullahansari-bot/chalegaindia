/** More → Language: English, বাংলা or हिन्दी (launch item 2). Saved on this phone. */
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { setLanguage, useLanguage, useT } from '@/lib/i18n';
import { AppText, Card, RadioOption, Screen, ScreenHeader, space } from '@/ui';

export default function LanguageScreen() {
  const t = useT();
  const language = useLanguage();

  return (
    <Screen edges={['top', 'bottom']} header={<ScreenHeader title={t.language.title} fallbackHref="/more" />}>
      <Card>
        <AppText tone="muted">{t.language.intro}</AppText>
        <View style={styles.options}>
          <RadioOption title={t.language.bengali} selected={language === 'bn'} onPress={() => setLanguage('bn')} />
          <RadioOption title={t.language.hindi} selected={language === 'hi'} onPress={() => setLanguage('hi')} />
          <RadioOption title={t.language.english} selected={language === 'en'} onPress={() => setLanguage('en')} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  options: { gap: space.sm, marginTop: space.lg },
});
