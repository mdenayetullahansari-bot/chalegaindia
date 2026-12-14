import React, { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
import { FEATURES } from '@/lib/features';
import { useLanguage, useT } from '@/lib/i18n';
import { localTopicByKey } from '@/lib/health/topicText';
import {
  AppText,
  Button,
  Card,
  IconBadge,
  ListRow,
  Screen,
  ScreenHeader,
  StatusPill,
  colors,
  radius,
  space,
} from '@/ui';

const getTodayKey = () => {
  const today = new Date();
  return (
    today.getFullYear() +
    '-' +
    String(today.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(today.getDate()).padStart(2, '0')
  );
};

export default function HealthTopicScreen() {
  const router = useRouter();
  const t = useT();
  const language = useLanguage();
  const params = useLocalSearchParams();

  const topicParam = Array.isArray(params.topic) ? params.topic[0] : params.topic;
  const missionParam = Array.isArray(params.mission) ? params.mission[0] : params.mission;

  // Health education content: src/lib/health/education.ts.
  const topic = topicParam || 'Heart';
  const data = localTopicByKey(topic, language);

  const isHealthMission = missionParam === 'health' || topic === 'Heart';

  /**
   * Whether today's check-in is already saved. Read from the server
   * (daily_health_checkins) — the old local mission cache is no longer
   * written anywhere, so it always reported "not done".
   */
  const [checkedInToday, setCheckedInToday] = useState<boolean | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!isHealthMission) return;
      let active = true;

      (async () => {
        try {
          const {
            data: { user },
          } = await supabase.auth.getUser();
          if (!user) {
            if (active) setCheckedInToday(false);
            return;
          }
          const { data: row, error } = await supabase
            .from('daily_health_checkins')
            .select('checkin_date')
            .eq('user_id', user.id)
            .eq('checkin_date', getTodayKey())
            .maybeSingle();
          if (error) throw error;
          if (active) setCheckedInToday(!!row);
        } catch (error) {
          console.log('Could not load check-in status:', error);
          if (active) setCheckedInToday(null);
        }
      })();

      return () => {
        active = false;
      };
    }, [isHealthMission]),
  );

  return (
    <Screen
      edges={['top', 'bottom']}
      header={<ScreenHeader title={data.title} subtitle={t.topic.header} fallbackHref="/explore" />}
    >
      {/* Hero */}
      <View style={styles.hero}>
        <IconBadge name={data.icon} tone={data.tone} size="lg" />
        <AppText variant="title" accessibilityRole="header" style={styles.mt12}>
          {data.title}
        </AppText>
        <AppText tone="muted" style={styles.mt4}>
          {data.subtitle}
        </AppText>
      </View>

      {/* Emergency signs first, so they are never missed */}
      {data.emergency ? (
        <Card style={[styles.mt16, styles.emergency]}>
          <View style={styles.row}>
            <Ionicons name="warning" size={22} color={colors.danger} />
            <AppText variant="subheading" style={[styles.flex, styles.dangerText]}>
              {data.emergency.title}
            </AppText>
          </View>
          {data.emergency.signs.map((sign, i) => (
            <View key={i} style={[styles.bullet, styles.mt8]}>
              <AppText style={styles.dangerText}>•</AppText>
              <AppText style={styles.flex}>{sign}</AppText>
            </View>
          ))}
          <AppText variant="bodyStrong" style={[styles.mt12, styles.dangerText]}>
            {data.emergency.action}
          </AppText>
          <Button
            label={data.emergency.call?.label ?? t.topic.call112}
            icon="call"
            variant="danger"
            fullWidth
            onPress={() => Linking.openURL(`tel:${data.emergency!.call?.number ?? '112'}`).catch(() => undefined)}
            style={styles.mt12}
          />
        </Card>
      ) : null}

      {/* Key facts */}
      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {t.topic.keyFacts}
      </AppText>
      <Card padded={false}>
        {data.facts.map((fact, index) => (
          <View key={index} style={[styles.tipRow, index > 0 && styles.divider]}>
            <Ionicons name="information-circle" size={22} color={colors.info} />
            <AppText style={styles.flex}>{fact}</AppText>
          </View>
        ))}
      </Card>

      {/* Tips */}
      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {t.topic.tips}
      </AppText>
      <Card padded={false}>
        {data.tips.map((tip, index) => (
          <View key={index} style={[styles.tipRow, index > 0 && styles.divider]}>
            <View style={styles.tipNum}>
              <AppText variant="caption" tone="primary" style={styles.bold}>
                {index + 1}
              </AppText>
            </View>
            <AppText style={styles.flex}>{tip}</AppText>
          </View>
        ))}
      </Card>

      {/* When to see a doctor */}
      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {t.topic.seeDoctor}
      </AppText>
      <Card padded={false}>
        {data.seeDoctor.map((item, index) => (
          <View key={index} style={[styles.tipRow, index > 0 && styles.divider]}>
            <Ionicons name="medkit" size={20} color={colors.warning} />
            <AppText style={styles.flex}>{item}</AppText>
          </View>
        ))}
      </Card>

      {/* Matching tool in the app */}
      {data.tool ? (
        <Button
          label={data.tool.label}
          icon="arrow-forward"
          iconPosition="right"
          variant="secondary"
          fullWidth
          onPress={() => router.push(data.tool!.route)}
          style={styles.mt16}
        />
      ) : null}

      {/* Sources */}
      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {t.topic.sources}
      </AppText>
      <Card padded={false}>
        {data.sources.map((source, index) => {
          const [publisher, ...page] = source.name.split(' – ');
          return (
          <ListRow
            key={source.url + index}
            divider={index > 0}
            icon="open-outline"
            tone="neutral"
            title={publisher}
            subtitle={page.join(' – ') || undefined}
            onPress={() => Linking.openURL(source.url).catch(() => undefined)}
          />
          );
        })}
      </Card>

      <AppText variant="caption" tone="subtle" style={styles.mt12}>
        {t.topic.disclaimer}
      </AppText>

      {/* Check-in prompt */}
      {isHealthMission ? (
        <Card style={styles.checkin}>
          <View style={styles.row}>
            <IconBadge
              name={checkedInToday ? 'checkmark-circle' : 'heart'}
              tone={checkedInToday ? 'success' : 'danger'}
            />
            <View style={styles.flex}>
              <AppText variant="subheading">
                {checkedInToday ? t.topic.checkInDone : t.topic.checkInTodo}
              </AppText>
              <AppText variant="caption" tone="muted">
                {checkedInToday ? t.topic.checkInSaved : t.topic.checkInPrompt}
              </AppText>
            </View>
            {checkedInToday ? <StatusPill label={t.topic.done} tone="success" /> : null}
          </View>
          <Button
            label={checkedInToday ? t.topic.viewCheckIn : t.topic.startCheckIn}
            variant={checkedInToday ? 'secondary' : 'primary'}
            icon={checkedInToday ? 'eye-outline' : 'arrow-forward'}
            iconPosition={checkedInToday ? 'left' : 'right'}
            fullWidth
            onPress={() => router.push('/daily-health-checkin')}
            style={styles.mt12}
          />
        </Card>
      ) : null}

      {/* Next steps */}
      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {t.topic.keepGoing}
      </AppText>
      <Card padded={false}>
        <ListRow
          icon="walk"
          tone="primary"
          title={t.topic.startWalking}
          subtitle={t.topic.startWalkingSub}
          onPress={() => router.push('/walking')}
        />
        {FEATURES.shopping ? (
          <ListRow
            divider
            icon="bag-handle"
            tone="success"
            title={t.topic.visitShop}
            subtitle={t.topic.visitShopSub}
            onPress={() => router.push('/shop')}
          />
        ) : null}
      </Card>

      <View style={styles.sign}>
        <Ionicons name="heart" size={14} color={colors.textSubtle} />
        <AppText variant="caption" tone="subtle">
          Har kadam zaroori hai. Every step matters.
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  emergency: { borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.dangerSoft },
  dangerText: { color: colors.danger },
  bullet: { flexDirection: 'row', gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  hero: { paddingTop: space.sm },
  section: { marginTop: space.xxl, marginBottom: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  tipRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.lg },
  tipNum: {
    width: 26,
    height: 26,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkin: { marginTop: space.xl },
  sign: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: space.xxl,
  },
});
