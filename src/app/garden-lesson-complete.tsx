import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { supabase } from '@/lib/supabase';
import { LESSONS } from '@/components/garden/lessonCatalog';
import { useT } from '@/lib/i18n';
import {
  AppText,
  Button,
  Card,
  IconBadge,
  ProgressBar,
  Screen,
  colors,
  palette,
  space,
  tones,
} from '@/ui';

const lessons = LESSONS;

export default function GardenLessonComplete() {
  const router = useRouter();
  const t = useT();
  const w = t.gardenDone;
  type Lesson = (typeof lessons)[number];
  const titleOf = (l: Lesson) => t.garden.catalog[l.slug]?.title ?? l.title;
  const timeOf = (l: Lesson) => {
    const n = parseInt(l.time, 10);
    return Number.isNaN(n) ? l.time : t.garden.minutes(n);
  };
  const { lesson } = useLocalSearchParams<{ lesson?: string }>();
  const [completedCount, setCompletedCount] = React.useState<number | null>(null);
  const [completedSlugs, setCompletedSlugs] = React.useState<string[]>([]);
  const [progressFailed, setProgressFailed] = React.useState(false);

  const current = lessons.find((item) => item.slug === lesson) ?? lessons[0];

  React.useEffect(() => {
    const loadProgress = async () => {
      const { data, error } = await supabase.rpc('get_my_garden_lesson_progress');

      if (!error) {
        const completed = new Set(
          (data ?? []).map((row: { lesson_slug?: string }) => row.lesson_slug).filter(Boolean),
        );
        const slugs = lessons.filter((item) => completed.has(item.slug)).map((item) => item.slug);

        // The lesson was just completed. If the progress read briefly lags,
        // include the lesson from the current route so the success screen
        // never shows stale progress immediately after completion.
        if (lesson && lessons.some((item) => item.slug === lesson) && !slugs.includes(lesson)) {
          slugs.push(lesson);
        }

        setCompletedSlugs(slugs);
        setCompletedCount(slugs.length);
      } else {
        setProgressFailed(true);
      }
    };

    loadProgress();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isComplete = completedCount === lessons.length;
  const currentIndex = lessons.findIndex((item) => item.slug === lesson);
  const nextLesson =
    lessons
      .slice(currentIndex >= 0 ? currentIndex + 1 : 0)
      .find((item) => !completedSlugs.includes(item.slug)) ?? null;

  const tone = isComplete ? tones.streak : tones.success;

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.status}>
        <View style={[styles.circle, { backgroundColor: tone.bg }]}>
          <View style={[styles.inner, { backgroundColor: tone.fg }]}>
            <Ionicons name={isComplete ? 'trophy' : 'checkmark'} size={34} color={palette.white} />
          </View>
        </View>
        <AppText variant="overline" tone="success" style={styles.mt16}>
          {isComplete ? w.milestone : w.lessonComplete}
        </AppText>
        <AppText variant="title" align="center" accessibilityRole="header" style={styles.mt4}>
          {isComplete ? w.youDidIt : w.greatJob}
        </AppText>
        <AppText tone="muted" align="center" style={styles.mt4}>
          {isComplete
            ? w.allBody(lessons.length)
            : w.oneBody(titleOf(current))}
        </AppText>
      </View>

      <Card>
        <AppText variant="overline" tone="muted">
          {w.progress}
        </AppText>
        <AppText variant="subheading" style={styles.mt4}>
          {completedCount === null
            ? progressFailed
              ? w.offline
              : w.updating
            : w.completedOf(completedCount, lessons.length)}
        </AppText>
        <View style={styles.mt12}>
          <ProgressBar
            value={(completedCount ?? 0) / lessons.length}
            color={isComplete ? colors.streak : colors.success}
            accessibilityLabel={t.garden.completedLabel}
          />
        </View>
        {completedCount !== null ? (
          <AppText variant="caption" tone="muted" style={styles.mt8}>
            {isComplete
              ? w.certReady
              : t.garden.moreToGo(lessons.length - completedCount)}
          </AppText>
        ) : null}
      </Card>

      <Card style={styles.mt12}>
        <AppText variant="overline" tone="success">
          {isComplete ? w.nextMilestone : w.keepGrowing}
        </AppText>
        {isComplete ? (
          <>
            <View style={[styles.row, styles.mt8]}>
              <IconBadge name="ribbon" tone="streak" />
              <View style={styles.flex}>
                <AppText variant="subheading">{t.garden.claim}</AppText>
                <AppText variant="caption" tone="muted">
                  {w.claimBody}
                </AppText>
              </View>
            </View>
            <Button
              label={w.claimButton}
              icon="ribbon"
              fullWidth
              onPress={() => router.replace('/garden-certificate')}
              style={styles.mt16}
            />
          </>
        ) : (
          <>
            {nextLesson ? (
              <View style={[styles.row, styles.mt8]}>
                <IconBadge name={nextLesson.icon} tone="primary" />
                <View style={styles.flex}>
                  <AppText variant="subheading">{titleOf(nextLesson)}</AppText>
                  <AppText variant="caption" tone="muted">
                    {w.nextBody(timeOf(nextLesson))}
                  </AppText>
                </View>
              </View>
            ) : null}
            <Button
              label={nextLesson ? w.nextLesson : w.seeAll}
              icon="arrow-forward"
              iconPosition="right"
              fullWidth
              onPress={() =>
                nextLesson ? router.replace(nextLesson.route) : router.replace('/garden-learn')
              }
              style={styles.mt16}
            />
          </>
        )}
      </Card>

      <Button
        label={w.back}
        variant="ghost"
        fullWidth
        onPress={() => router.replace('/garden-learn')}
        style={styles.mt12}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  status: { alignItems: 'center', paddingTop: space.xl, paddingBottom: space.xxl },
  circle: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  inner: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
});
