import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { supabase } from '@/lib/supabase';
import { LESSONS } from '@/components/garden/lessonCatalog';
import { useT } from '@/lib/i18n';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  IconBadge,
  ProgressBar,
  Screen,
  ScreenHeader,
  StatusPill,
  colors,
  palette,
  radius,
  space,
} from '@/ui';

export default function GardenLearnScreen() {
  const router = useRouter();
  const w = useT().garden;
  type Lesson = (typeof LESSONS)[number];
  const titleOf = (l: Lesson) => w.catalog[l.slug]?.title ?? l.title;
  const descriptionOf = (l: Lesson) => w.catalog[l.slug]?.description ?? l.description;
  const timeOf = (l: Lesson) => {
    const n = parseInt(l.time, 10);
    return Number.isNaN(n) ? l.time : w.minutes(n);
  };
  const [completedSlugs, setCompletedSlugs] = React.useState<string[]>([]);
  const [progressLoading, setProgressLoading] = React.useState(true);
  const [progressError, setProgressError] = React.useState(false);

  const loadProgress = React.useCallback(async () => {
    setProgressLoading(true);
    setProgressError(false);

    const { data: userData, error: userError } = await supabase.auth.getUser();

    // A failed lookup (e.g. offline) is an error, not "signed out".
    if (userError && userError.name !== 'AuthSessionMissingError') {
      console.error('GardenVerse progress load failed:', userError);
      setCompletedSlugs([]);
      setProgressError(true);
      setProgressLoading(false);
      return;
    }

    if (!userData.user) {
      setCompletedSlugs([]);
      setProgressLoading(false);
      return;
    }

    const { data, error } = await supabase.rpc('get_my_garden_lesson_progress');

    if (error) {
      console.error('GardenVerse progress load failed:', error);
      setCompletedSlugs([]);
      setProgressError(true);
    } else {
      setCompletedSlugs(
        (data ?? [])
          .map((row: { lesson_slug?: string }) => row.lesson_slug)
          .filter((slug: string | undefined): slug is string => Boolean(slug)),
      );
    }

    setProgressLoading(false);
  }, []);

  // Refresh when returning from a lesson so ticks update.
  useFocusEffect(
    React.useCallback(() => {
      loadProgress();
    }, [loadProgress]),
  );

  const completedCount = LESSONS.filter((l) => completedSlugs.includes(l.slug)).length;
  const allComplete = completedCount === LESSONS.length;
  const remainingCount = LESSONS.length - completedCount;
  const nextLesson = LESSONS.find((l) => !completedSlugs.includes(l.slug)) ?? LESSONS[0];

  return (
    <Screen
      edges={['top', 'bottom']}
      header={
        <ScreenHeader
          title={w.learnTitle}
          subtitle="GardenVerse"
          onBack={() => router.replace('/garden')}
        />
      }
    >
      <AppText tone="muted" style={styles.intro}>
        {w.learnIntro}
      </AppText>

      {/* Progress */}
      <Card variant="hero" style={styles.hero}>
        <AppText variant="overline" tone="onDarkMuted">
          {w.progress}
        </AppText>
        <View style={styles.countRow}>
          <AppText variant="metric" tone="onDark" style={styles.tabular}>
            {progressLoading || progressError ? '—' : completedCount}
          </AppText>
          <AppText tone="onDarkMuted" style={styles.semibold}>
            {w.ofLessons(LESSONS.length)}
          </AppText>
        </View>
        <ProgressBar
          value={completedCount / LESSONS.length}
          color={allComplete ? palette.limeBright : palette.tealBright}
          track={palette.midnight3}
          height={10}
          accessibilityLabel={w.completedLabel}
        />
        <AppText tone="onDarkMuted" style={styles.mt12}>
          {progressLoading
            ? w.checking
            : progressError
              ? w.unavailable
              : allComplete
                ? w.allDone
                : w.moreToGo(remainingCount)}
        </AppText>

        {allComplete ? (
          <Button
            label={w.claim}
            icon="ribbon"
            variant="onDark"
            fullWidth
            onPress={() => router.push('/garden-certificate')}
            style={styles.mt16}
          />
        ) : !progressLoading && !progressError ? (
          <Button
            label={completedCount === 0 ? w.startFirst : w.continueTo(titleOf(nextLesson))}
            icon="arrow-forward"
            iconPosition="right"
            variant="onDark"
            fullWidth
            onPress={() => router.push(nextLesson.route)}
            style={styles.mt16}
          />
        ) : null}
      </Card>

      {progressError ? (
        <View style={styles.mt12}>
          <ErrorState
            compact
            title={w.loadError}
            message={w.loadErrorBody}
            onRetry={loadProgress}
          />
        </View>
      ) : null}

      {/* Lessons */}
      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {w.lessons}
      </AppText>
      <Card padded={false}>
        {LESSONS.map((lesson, index) => {
          const completed = completedSlugs.includes(lesson.slug);
          return (
            <Pressable
              key={lesson.slug}
              onPress={() => router.push(lesson.route)}
              accessibilityRole="button"
              accessibilityLabel={w.lessonLabel(index + 1, titleOf(lesson), timeOf(lesson), completed)}
              style={({ pressed }) => [
                styles.lessonRow,
                index > 0 && styles.divider,
                pressed && styles.pressed,
              ]}
            >
              <IconBadge
                name={completed ? 'checkmark' : lesson.icon}
                tone={completed ? 'success' : 'primary'}
              />
              <View style={styles.flex}>
                <View style={styles.metaRow}>
                  <AppText variant="caption" tone="muted">
                    {w.lessonMeta(index + 1, timeOf(lesson))}
                  </AppText>
                  {completed ? <StatusPill label={w.done} tone="success" /> : null}
                </View>
                <AppText variant="subheading">{titleOf(lesson)}</AppText>
                <AppText variant="caption" tone="muted" numberOfLines={2}>
                  {descriptionOf(lesson)}
                </AppText>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
            </Pressable>
          );
        })}
      </Card>

      {!allComplete ? (
        <Card variant="muted" style={styles.mt12}>
          <View style={styles.row}>
            <Ionicons name="ribbon-outline" size={20} color={colors.textMuted} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              {w.certificateNote(LESSONS.length)}
            </AppText>
          </View>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  semibold: { fontWeight: '600' },
  tabular: { fontVariant: ['tabular-nums'] },
  pressed: { backgroundColor: colors.surfaceMuted },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  intro: { marginBottom: space.lg },
  hero: { padding: space.xl, borderRadius: radius.xl },
  countRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space.sm,
    marginTop: space.sm,
    marginBottom: space.md,
  },
  section: { marginTop: space.xxl, marginBottom: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  lessonRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
});
