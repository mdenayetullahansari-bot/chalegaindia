import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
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
import type { IconName, Tone } from '@/ui';

type HealthTopic = {
  emoji: string;
  title: string;
  subtitle: string;
  tips: string[];
};

/** Visual treatment per topic; matches the Health tab grid. */
const TOPIC_STYLE: Record<string, { icon: IconName; tone: Tone }> = {
  Heart: { icon: 'heart', tone: 'danger' },
  Water: { icon: 'water', tone: 'info' },
  Diet: { icon: 'nutrition', tone: 'success' },
  Walking: { icon: 'walk', tone: 'primary' },
  Sleep: { icon: 'moon', tone: 'info' },
  Mind: { icon: 'happy', tone: 'streak' },
};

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

const healthData: Record<string, HealthTopic> = {
  Heart: {
    emoji: '❤️',
    title: 'Heart Health',
    subtitle:
      'Take care of your heart, one healthy habit at a time.',
    tips: [
      'Walk regularly and keep your body active.',
      'Choose more fruits, vegetables and whole foods.',
      'Limit foods that are very high in salt, sugar or unhealthy fats.',
      'Get enough sleep and make time to relax.',
      'If you have concerns about your heart, speak with a healthcare professional.',
    ],
  },

  Water: {
    emoji: '💧',
    title: 'Stay Hydrated',
    subtitle:
      'Water is an important part of a healthy daily routine.',
    tips: [
      'Keep a bottle of water with you during the day.',
      'Drink regularly rather than waiting until you are very thirsty.',
      'Drink more when the weather is hot or you are physically active.',
      'Choose water instead of sugary drinks more often.',
      'Your hydration needs can vary depending on your body and activity.',
    ],
  },

  Diet: {
    emoji: '🥗',
    title: 'Eat Better',
    subtitle:
      'Small changes in your daily food choices can make a difference.',
    tips: [
      'Add more seasonal fruits and vegetables to your meals.',
      'Choose a variety of nutritious foods.',
      'Include whole grains, pulses and other wholesome foods.',
      'Try to reduce highly processed foods and excess added sugar.',
      'Enjoy your food and aim for balance rather than perfection.',
    ],
  },

  Walking: {
    emoji: '🚶',
    title: 'Keep Walking',
    subtitle:
      'Every step is a step towards a more active lifestyle.',
    tips: [
      'Start with a comfortable amount of walking.',
      'Try to make walking part of your daily routine.',
      'Take short walking breaks during long periods of sitting.',
      'Walk with family or friends to make it more enjoyable.',
      'Gradually increase your activity as your fitness improves.',
    ],
  },

  Sleep: {
    emoji: '😴',
    title: 'Better Sleep',
    subtitle:
      'Good sleep gives your body and mind time to recover.',
    tips: [
      'Try to keep a regular sleep and wake-up schedule.',
      'Create a calm and comfortable bedtime routine.',
      'Reduce screen use close to bedtime when possible.',
      'Avoid heavy meals or excessive caffeine close to bedtime.',
      'If sleep problems continue, consider speaking with a healthcare professional.',
    ],
  },

  Mind: {
    emoji: '🧠',
    title: 'Mind & Wellbeing',
    subtitle:
      'Looking after your mind is part of looking after your health.',
    tips: [
      'Take a few minutes each day to slow down and relax.',
      'Spend time with people who make you feel supported.',
      'Get outside and enjoy a little fresh air and movement.',
      'Make time for hobbies and activities you enjoy.',
      'If you are struggling emotionally, consider talking to someone you trust or a healthcare professional.',
    ],
  },
};

export default function HealthTopicScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();

  const topicParam = Array.isArray(params.topic) ? params.topic[0] : params.topic;
  const missionParam = Array.isArray(params.mission) ? params.mission[0] : params.mission;

  const topic = topicParam || 'Heart';
  const data = healthData[topic] || healthData.Heart;
  const look = TOPIC_STYLE[topic] ?? TOPIC_STYLE.Heart;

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
      header={<ScreenHeader title={data.title} subtitle="Health topic" fallbackHref="/explore" />}
    >
      {/* Hero */}
      <View style={styles.hero}>
        <IconBadge name={look.icon} tone={look.tone} size="lg" />
        <AppText variant="title" accessibilityRole="header" style={styles.mt12}>
          {data.title}
        </AppText>
        <AppText tone="muted" style={styles.mt4}>
          {data.subtitle}
        </AppText>
      </View>

      {/* Tips */}
      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        Simple tips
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

      <AppText variant="caption" tone="subtle" style={styles.mt12}>
        General wellness information, not medical advice. For health concerns, please speak with a
        healthcare professional.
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
                {checkedInToday ? 'Today’s check-in is done' : 'Complete your health check-in'}
              </AppText>
              <AppText variant="caption" tone="muted">
                {checkedInToday
                  ? 'Your answers for today are saved.'
                  : 'Take 30 seconds to check in and earn 10 Chalega Points.'}
              </AppText>
            </View>
            {checkedInToday ? <StatusPill label="Done" tone="success" /> : null}
          </View>
          <Button
            label={checkedInToday ? 'View check-in' : 'Start check-in'}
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
        Keep going
      </AppText>
      <Card padded={false}>
        <ListRow
          icon="walk"
          tone="primary"
          title="Start walking"
          subtitle="Every step counts towards your goal"
          onPress={() => router.push('/walking')}
        />
        <ListRow
          divider
          icon="bag-handle"
          tone="success"
          title="Visit the Health Shop"
          subtitle="Fresh food and everyday essentials"
          onPress={() => router.push('/shop')}
        />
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
  mt12: { marginTop: space.md },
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
