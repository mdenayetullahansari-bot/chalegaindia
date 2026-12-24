/**
 * More → Language: English, বাংলা, हिन्दी or اردو (launch item 2), and, in বাংলা,
 * whether numbers show in Bengali digits (daily-use idea 14). Both are saved on this phone.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Language, setLanguage, useLanguage, useT } from '@/lib/i18n';
import { setNumerals, useNumerals } from '@/lib/i18n/numerals';
import { restoreAllReminders } from '@/lib/reminders';
import { AppText, Card, RadioOption, Screen, ScreenHeader, SectionHeader, space } from '@/ui';

/** Scheduled reminders keep the text they were made with, so make them again. */
const choose = async (next: Language) => {
  await setLanguage(next);
  void restoreAllReminders();
};

export default function LanguageScreen() {
  const t = useT();
  const language = useLanguage();
  const numerals = useNumerals();

  return (
    <Screen edges={['top', 'bottom']} header={<ScreenHeader title={t.language.title} fallbackHref="/more" />}>
      <Card>
        <AppText tone="muted">{t.language.intro}</AppText>
        <View style={styles.options}>
          <RadioOption title={t.language.bengali} selected={language === 'bn'} onPress={() => choose('bn')} />
          <RadioOption title={t.language.hindi} selected={language === 'hi'} onPress={() => choose('hi')} />
          <RadioOption title={t.language.urdu} selected={language === 'ur'} onPress={() => choose('ur')} />
          <RadioOption title={t.language.english} selected={language === 'en'} onPress={() => choose('en')} />
        </View>
      </Card>

      {language === 'bn' ? (
        <>
          <SectionHeader title={t.language.numbersTitle} />
          <Card>
            {/* This card compares the two kinds of digit, so it always shows both as written. */}
            <AppText tone="muted" latinDigits>
              {t.language.numbersIntro}
            </AppText>
            <View style={styles.options}>
              <RadioOption
                title={t.language.numbersBengali}
                selected={numerals === 'bengali'}
                onPress={() => void setNumerals('bengali')}
                latinDigits
              />
              <RadioOption
                title={t.language.numbersLatin}
                selected={numerals === 'latin'}
                onPress={() => void setNumerals('latin')}
                latinDigits
              />
            </View>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  options: { gap: space.sm, marginTop: space.lg },
});
