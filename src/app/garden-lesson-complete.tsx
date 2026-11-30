import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { supabase } from '@/lib/supabase';
import { LESSONS } from '@/components/garden/lessonCatalog';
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
          {isComplete ? 'Milestone unlocked' : 'Lesson complete'}
        </AppText>
        <AppText variant="title" align="center" accessibilityRole="header" style={styles.mt4}>
          {isComplete ? 'You did it!' : 'Great job!'}
        </AppText>
        <AppText tone="muted" align="center" style={styles.mt4}>
          {isComplete
            ? `You completed all ${lessons.length} GardenVerse Learn & Grow lessons.`
            : `You completed “${current.title}”. One more step toward becoming a confident home gardener.`}
        </AppText>
      </View>

      <Card>
        <AppText variant="overline" tone="muted">
          Your progress
        </AppText>
        <AppText variant="subheading" style={styles.mt4}>
          {completedCount === null
            ? progressFailed
              ? 'Progress will update when you’re back online'
              : 'Updating…'
            : `${completedCount} / ${lessons.length} lessons completed`}
        </AppText>
        <View style={styles.mt12}>
          <ProgressBar
            value={(completedCount ?? 0) / lessons.length}
            color={isComplete ? colors.streak : colors.success}
            accessibilityLabel="Lessons completed"
          />
        </View>
        {completedCount !== null ? (
          <AppText variant="caption" tone="muted" style={styles.mt8}>
            {isComplete
              ? 'Your GardenVerse certificate is ready.'
              : `${lessons.length - completedCount} more ${
                  lessons.length - completedCount === 1 ? 'lesson' : 'lessons'
                } to unlock your certificate.`}
          </AppText>
        ) : null}
      </Card>

      <Card style={styles.mt12}>
        <AppText variant="overline" tone="success">
          {isComplete ? 'Next milestone' : 'Keep growing'}
        </AppText>
        {isComplete ? (
          <>
            <View style={[styles.row, styles.mt8]}>
              <IconBadge name="ribbon" tone="streak" />
              <View style={styles.flex}>
                <AppText variant="subheading">Claim your certificate</AppText>
                <AppText variant="caption" tone="muted">
                  You have completed the full GardenVerse Learn & Grow programme.
                </AppText>
              </View>
            </View>
            <Button
              label="Claim certificate"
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
                  <AppText variant="subheading">{nextLesson.title}</AppText>
                  <AppText variant="caption" tone="muted">
                    {nextLesson.time} · Continue building your gardening knowledge.
                  </AppText>
                </View>
              </View>
            ) : null}
            <Button
              label={nextLesson ? 'Next lesson' : 'See all lessons'}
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
        label="Back to Learn & Grow"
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
