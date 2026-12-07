import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import { supabase } from '@/lib/supabase';
import { useT } from '@/lib/i18n';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  IconBadge,
  Screen,
  ScreenHeader,
  StatusPill,
  colors,
  radius,
  space,
} from '@/ui';
import { lessonBySlug } from './lessonCatalog';

/** Lesson text, kept word-for-word from the original lesson screens. */
export type LessonContent = {
  slug: string;
  completeRoute: Href;
  errLabel: string;
  eyebrow: string;
  title: string;
  intro: string;
  infoTitle: string;
  infoText: string;
  sectionTitle: string;
  points: { emoji: string; title: string; text: string }[];
  actionEyebrow: string;
  actionTitle: string;
  actionText: string;
  button: string;
  footer: string;
};

/**
 * Shared layout for every GardenVerse lesson.
 *
 * Completion logic is the same as the previous per-lesson screens:
 * call `complete_garden_lesson` with the lesson slug, then replace to the
 * completion route. The only difference is that a failure is now shown
 * to the learner instead of only being logged.
 */
export function LessonScreen({ lesson: english }: { lesson: LessonContent }) {
  const router = useRouter();
  const w = useT().garden;
  // Bengali and Hindi text replaces the English; emoji and routes stay. Points match by position.
  const tr = w.lessonText[english.slug];
  const lesson: LessonContent = tr
    ? { ...english, ...tr, points: english.points.map((p, i) => ({ ...p, ...tr.points[i] })) }
    : english;
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const info = lessonBySlug(lesson.slug);

  const completeLesson = async () => {
    setSaving(true);
    setFailed(false);

    const { error } = await supabase.rpc('complete_garden_lesson', {
      p_lesson_slug: lesson.slug,
    });

    if (error) {
      console.error(lesson.errLabel, error);
      setSaving(false);
      setFailed(true);
      return;
    }

    router.replace(lesson.completeRoute);
  };

  // "1. Size" → number badge + "Size"; text itself is unchanged.
  const splitTitle = (t: string) => {
    const m = t.match(/^(\d+)\.\s*(.*)$/);
    return m ? { n: m[1], text: m[2] } : { n: null, text: t };
  };

  const level = lesson.eyebrow.split('•')[1]?.trim() ?? '';
  const levelLabel =
    level.toUpperCase() === 'BEGINNER' ? w.beginner : level.charAt(0) + level.slice(1).toLowerCase();
  const minutes = info ? parseInt(info.time, 10) : NaN;
  const timeLabel = info?.time ? (Number.isNaN(minutes) ? info.time : w.minutes(minutes)) : '';

  return (
    <Screen
      edges={['top', 'bottom']}
      header={
        <ScreenHeader
          title={lesson.title}
          subtitle={w.lessonSubtitle}
          onBack={() => router.replace('/garden-learn')}
        />
      }
    >
      {/* Intro */}
      <View style={styles.hero}>
        <IconBadge name={info?.icon ?? 'leaf'} tone="success" size="lg" />
        <View style={styles.pills}>
          {level ? <StatusPill label={levelLabel} tone="success" /> : null}
          {timeLabel ? <StatusPill label={timeLabel} icon="time-outline" /> : null}
        </View>
        <AppText variant="title" accessibilityRole="header" style={styles.mt12}>
          {lesson.title}
        </AppText>
        <AppText tone="muted" style={styles.mt4}>
          {lesson.intro}
        </AppText>
      </View>

      <Card variant="muted" style={styles.info}>
        <AppText variant="subheading">{lesson.infoTitle}</AppText>
        <AppText tone="muted" style={styles.mt4}>
          {lesson.infoText}
        </AppText>
      </Card>

      {/* Points */}
      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {lesson.sectionTitle}
      </AppText>
      <Card padded={false}>
        {lesson.points.map((point, index) => {
          const { n, text } = splitTitle(point.title);
          return (
            <View key={point.title} style={[styles.point, index > 0 && styles.divider]}>
              <View style={styles.num}>
                <AppText variant="caption" tone="success" style={styles.bold}>
                  {n ?? index + 1}
                </AppText>
              </View>
              <View style={styles.flex}>
                <AppText variant="subheading">{text}</AppText>
                <AppText tone="muted" style={styles.mt4}>
                  {point.text}
                </AppText>
              </View>
            </View>
          );
        })}
      </Card>

      {/* Action */}
      <Card style={styles.action}>
        <AppText variant="overline" tone="success">
          {lesson.actionEyebrow}
        </AppText>
        <AppText variant="subheading" style={styles.mt4}>
          {lesson.actionTitle}
        </AppText>
        <AppText tone="muted" style={styles.mt4}>
          {lesson.actionText}
        </AppText>

        {failed ? (
          <View style={styles.mt12}>
            <ErrorState
              compact
              title={w.saveError}
              message={w.saveErrorBody}
            />
          </View>
        ) : null}

        <Button
          label={saving ? w.saving : failed ? w.tryAgain : w.markComplete}
          icon={failed ? 'refresh' : 'checkmark'}
          loading={saving}
          fullWidth
          onPress={completeLesson}
          style={styles.mt16}
        />
      </Card>

      <AppText variant="caption" tone="subtle" align="center" style={styles.footer}>
        {lesson.footer}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  mt4: { marginTop: space.xs },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  hero: { paddingTop: space.sm },
  pills: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  info: { marginTop: space.xl },
  section: { marginTop: space.xxl, marginBottom: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  point: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.lg },
  num: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  action: { marginTop: space.xl, borderColor: colors.success, borderWidth: 1 },
  footer: { marginTop: space.xl },
});
