/**
 * Today: "Your 3 for today" (picked from the person's own day: steps left,
 * the ward match, family, the next walk or event, festival walks) and the
 * live para strip. One server call (get_my_today), refreshed on focus.
 */
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useT, type Strings } from '@/lib/i18n';
import { getMyToday, type MyToday } from '@/services/progressService';
import { AppText, Card, IconBadge, SectionHeader, colors, radius, space } from '@/ui';
import type { IconName, Tone } from '@/ui';

type Pick = { key: string; icon: IconName; tone: Tone; title: string; body: string; href: Href };

const fmt = (n: number) => Math.max(0, Math.round(n)).toLocaleString('en-IN');

function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

function shortDay(day: string): string {
  const d = new Date(`${day}T00:00:00`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Up to three picks, most useful first. Steps always lead. */
export function choosePicks(d: MyToday, steps: number, goal: number, w: Strings['today']): Pick[] {
  const picks: Pick[] = [];
  const left = goal - steps;
  if (left > 0) {
    picks.push({
      key: 'steps',
      icon: 'walk',
      tone: 'primary',
      title: w.stepsLeft(fmt(left)),
      // Over ~45 minutes left, suggest a first step instead of one long walk.
      body: left > 4500 ? w.stepsLeftChunk : w.stepsLeftBody(Math.max(5, Math.ceil(left / 100))),
      href: '/walking',
    });
  } else {
    picks.push({ key: 'steps', icon: 'checkmark-circle', tone: 'success', title: w.goalDone, body: w.goalDoneBody, href: '/friends' });
  }

  if (d.battle && d.battle.otherWard != null && d.battle.otherAvg != null) {
    const gap = Math.abs(d.battle.avg - d.battle.otherAvg);
    picks.push(
      d.battle.leading
        ? { key: 'battle', icon: 'trophy', tone: 'points', title: w.wardLeads(d.battle.ward, d.battle.otherWard, fmt(gap)), body: w.wardLeadsBody, href: '/ward-vs-ward' }
        : { key: 'battle', icon: 'trophy', tone: 'points', title: w.wardBehind(d.battle.ward, d.battle.otherWard, fmt(gap)), body: w.wardBehindBody, href: '/ward-vs-ward' },
    );
  } else if (d.ward == null) {
    picks.push({ key: 'ward', icon: 'location', tone: 'info', title: w.setWard, body: w.setWardBody, href: '/kmc-ward' });
  }

  if (d.ambassadorWalk) {
    const a = d.ambassadorWalk;
    picks.push({
      key: 'ambassadorWalk',
      icon: 'people',
      tone: 'success',
      title: a.when === 'today' ? w.groupWalkToday(a.time) : w.groupWalkTomorrow(a.time),
      body: w.groupWalkBody(a.place, a.name),
      href: '/para',
    });
  }
  if (d.family) {
    picks.push({
      key: 'family',
      icon: 'heart',
      tone: 'danger',
      title: w.familyQuiet(d.family.name),
      body: d.family.others > 0 ? w.familyQuietOthers(d.family.others) : w.familyQuietBody,
      href: '/family-circle',
    });
  }
  if (d.event) {
    picks.push({
      key: 'event',
      icon: 'people',
      tone: 'primary',
      title: d.event.title,
      body: w.eventBody(when(d.event.startsAt), d.event.venue, d.event.going, d.event.meGoing),
      href: '/events',
    });
  }
  if (d.communityDay) {
    picks.push({
      key: 'cday',
      icon: 'sunny',
      tone: 'streak',
      title: w.communityDay(shortDay(d.communityDay.day)),
      body: d.communityDay.meetTime ? w.communityDayAt(d.communityDay.meetTime) : w.communityDayBody,
      href: '/community-day',
    });
  }
  if (d.festival && !d.festival.visited) {
    picks.push({ key: 'festival', icon: 'sparkles', tone: 'streak', title: d.festival.title, body: w.festivalBody(shortDay(d.festival.endsOn)), href: '/festival-walks' });
  }
  if (picks.length < 3) {
    picks.push({ key: 'record', icon: 'navigate', tone: 'success', title: w.recordWalk, body: w.recordWalkBody, href: '/record-walk' });
  }
  if (picks.length < 3) {
    picks.push({ key: 'friends', icon: 'people', tone: 'points', title: w.addFriends, body: w.addFriendsBody, href: '/friends' });
  }
  return picks.slice(0, 3);
}

export function TodayPicks({ steps, goal }: { steps: number; goal: number }) {
  const t = useT();
  const w = t.today;
  const router = useRouter();
  const [data, setData] = useState<MyToday | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getMyToday()
        .then((d) => active && setData(d))
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, []),
  );

  if (!data) return null;
  const picks = choosePicks(data, Math.max(steps, data.steps), goal || data.goal, w);
  const para = data.para;
  const dow = new Date().getDay();
  const storyDay = dow === 0 ? 'sun' : dow === 1 ? 'mon' : null;

  return (
    <View>
      {storyDay ? (
        <Card variant="hero" style={styles.story} onPress={() => router.push('/week-story')} accessibilityLabel={w.storyTitle(storyDay === 'sun')}>
          <View style={styles.row}>
            <Ionicons name="calendar" size={24} color={colors.primaryOnDark} />
            <View style={styles.flex}>
              <AppText variant="bodyStrong" tone="onDark">
                {w.storyTitle(storyDay === 'sun')}
              </AppText>
              <AppText variant="caption" tone="onDarkMuted">
                {w.storyBody}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textOnDarkMuted} />
          </View>
        </Card>
      ) : null}

      <SectionHeader title={w.title} />
      <View style={styles.list}>
        {picks.map((p) => (
          <Card key={p.key} onPress={() => router.push(p.href)} accessibilityLabel={`${p.title}. ${p.body}`}>
            <View style={styles.row}>
              <IconBadge name={p.icon} tone={p.tone} />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{p.title}</AppText>
                <AppText variant="caption" tone="muted">
                  {p.body}
                </AppText>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
            </View>
          </Card>
        ))}
      </View>

      {data.ward != null ? (
        <Card variant="hero" style={styles.live} onPress={() => router.push('/para')} accessibilityLabel={w.liveTitle}>
          <View style={styles.liveTop}>
            <AppText variant="overline" tone="onDarkAccent">
              {w.liveTitle}
            </AppText>
            {para.walkingNow > 0 ? (
              <View style={styles.now}>
                <View style={styles.dot} />
                <AppText variant="caption" tone="onDarkMuted">
                  {w.now}
                </AppText>
              </View>
            ) : null}
          </View>
          <AppText variant="heading" tone="onDark" style={styles.liveCount}>
            {para.walkingNow > 0
              ? w.walkingNow(para.walkingNow)
              : para.walkedToday > 0
                ? w.walkedToday(para.walkedToday)
                : w.beFirst}
          </AppText>
          {para.friends.map((f, i) => (
            <AppText key={`${f.name}-${i}`} variant="caption" tone="onDarkMuted" style={styles.friendLine}>
              {f.goalHit ? w.friendGoal(f.name) : w.friendSteps(f.name, fmt(f.steps))}
            </AppText>
          ))}
          {para.friends.length === 0 ? (
            <AppText variant="caption" tone="onDarkMuted" style={styles.friendLine}>
              {w.liveHint}
            </AppText>
          ) : null}
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1, gap: 2 },
  live: { marginTop: space.md, borderRadius: radius.xl, gap: space.xs },
  story: { marginTop: space.md, borderRadius: radius.xl },
  liveTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  now: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#7FE26D' },
  liveCount: { marginTop: space.xs },
  friendLine: { marginTop: 2 },
});
