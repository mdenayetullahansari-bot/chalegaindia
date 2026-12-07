import React, { useCallback, useState } from 'react';
import { Linking, Share, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { getStrings, useT } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import {
  CommunityEvent,
  cancelRsvp,
  categoryInfo,
  directionsUrl,
  kolkataParts,
  listEvents,
  rsvp,
} from '@/services/eventsService';
import { errorMessage } from '@/services/skillsService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconBadge,
  LoadingState,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  colors,
  space,
} from '@/ui';

/**
 * Community health events: free local camps, walks, yoga and talks that
 * admins publish. People say they're going; only the count is shown.
 */
export default function EventsScreen() {
  const t = useT();
  if (!FEATURES.communityEvents) return <FeatureUnavailable title={t.events.title} />;
  return <Events />;
}

type T = ReturnType<typeof useT>;

/** "Sat, 6 Dec · 7:00 am – 8:30 am", in Kolkata time, in the app's language. */
function whenText(t: T, startsAt: string, endsAt: string): string {
  const s = kolkataParts(startsAt);
  const [y, m, d] = s.date.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const time = (iso: string) => {
    const [h, min] = kolkataParts(iso).time.split(':').map(Number);
    return t.dates.time(h % 24, min);
  };
  return `${t.dates.weekdaysShort[weekday]}, ${d} ${t.dates.monthsShort[m - 1]} · ${time(startsAt)} – ${time(endsAt)}`;
}

type Status = 'loading' | 'ready' | 'error' | 'signedOut';

function Events() {
  const router = useRouter();
  const w = useT().events;
  const [status, setStatus] = useState<Status>('loading');
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: 'danger' | 'success' } | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        setStatus('signedOut');
        return;
      }
      setEvents(await listEvents());
      setStatus('ready');
    } catch (e) {
      console.log('Events load error:', e);
      setStatus((s) => (s === 'ready' ? s : 'error'));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const run = async (key: string, action: () => Promise<string>) => {
    if (busy) return;
    setBusy(key);
    setMessage(null);
    try {
      setMessage({ text: await action(), tone: 'success' });
      await load();
    } catch (e) {
      setMessage({ text: errorMessage(e, getStrings().events.failed), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/more" />;

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }
  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="calendar-outline"
            title={w.signInTitle}
            message={w.signInBody}
            actionLabel={w.signIn}
            onAction={() => router.replace('/auth')}
          />
        </Card>
      </Screen>
    );
  }
  if (status === 'error') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title={w.errorTitle} message={w.errorBody} onRetry={load} />
        </Card>
      </Screen>
    );
  }

  const mine = events.filter((e) => e.iAmGoing);
  const others = events.filter((e) => !e.iAmGoing);

  const card = (e: CommunityEvent) => (
    <EventCard
      key={e.id}
      event={e}
      busy={busy}
      onGo={() =>
        run(`go:${e.id}`, async () => {
          await rsvp(e.id);
          return getStrings().events.going(e.title);
        })
      }
      onNotGo={() =>
        run(`no:${e.id}`, async () => {
          await cancelRsvp(e.id);
          return getStrings().events.notGoing;
        })
      }
    />
  );

  return (
    <Screen edges={['top', 'bottom']} header={header} onRefresh={load}>
      {message ? (
        <AppText variant="caption" tone={message.tone} style={styles.mb12}>
          {message.text}
        </AppText>
      ) : null}

      {events.length === 0 ? (
        <Card>
          <EmptyState icon="calendar-outline" title={w.emptyTitle} message={w.emptyBody} />
        </Card>
      ) : null}

      {mine.length > 0 ? (
        <>
          <SectionHeader title={w.yoursSection} />
          {mine.map(card)}
        </>
      ) : null}
      {others.length > 0 ? (
        <>
          <SectionHeader title={mine.length > 0 ? w.more : w.comingUp} />
          {others.map(card)}
        </>
      ) : null}

      <Card variant="muted" style={styles.mt16}>
        <View style={styles.row}>
          <Ionicons name="shield-checkmark-outline" size={20} color={colors.textMuted} />
          <AppText variant="caption" tone="muted" style={styles.flex}>
            {w.privacy}
          </AppText>
        </View>
      </Card>
    </Screen>
  );
}

function EventCard({
  event: e,
  busy,
  onGo,
  onNotGo,
}: {
  event: CommunityEvent;
  busy: string | null;
  onGo: () => void;
  onNotGo: () => void;
}) {
  const t = useT();
  const w = t.events;
  const cat = categoryInfo(e.category);
  const when = whenText(t, e.startsAt, e.endsAt);
  const cancelled = e.status === 'cancelled';
  const started = new Date(e.startsAt).getTime() <= Date.now();
  const full = e.capacity !== null && e.going >= e.capacity;
  const placesLeft = e.capacity !== null ? Math.max(0, e.capacity - e.going) : null;

  const share = () =>
    Share.share({
      message: `${e.title}\n${when}\n${e.venue}${e.address ? `, ${e.address}` : ''}\n${w.shareFooter(e.organiser)}`,
    }).catch((err) => console.log('Share failed:', err));

  return (
    <Card style={styles.mb12}>
      <View style={styles.row}>
        <IconBadge name={cat.icon} tone={cancelled ? 'neutral' : 'primary'} />
        <View style={styles.flex}>
          <AppText variant="overline" tone="muted">
            {w.categories[cat.key] ?? cat.label}
          </AppText>
          <AppText variant="bodyStrong">{e.title}</AppText>
        </View>
        {cancelled ? (
          <StatusPill label={w.cancelled} tone="danger" />
        ) : e.iAmGoing ? (
          <StatusPill label={w.goingPill} tone="success" />
        ) : started ? (
          <StatusPill label={w.onNow} tone="warning" />
        ) : null}
      </View>

      <View style={[styles.line, styles.mt12]}>
        <Ionicons name="time-outline" size={16} color={colors.textMuted} />
        <AppText variant="caption" style={styles.flex}>
          {when}
        </AppText>
      </View>
      <View style={[styles.line, styles.mt4]}>
        <Ionicons name="location-outline" size={16} color={colors.textMuted} />
        <AppText variant="caption" style={styles.flex}>
          {e.venue}
          {e.address ? `, ${e.address}` : ''}
          {e.wardId ? w.ward(e.wardId) : ''}
        </AppText>
      </View>
      <View style={[styles.line, styles.mt4]}>
        <Ionicons name="people-outline" size={16} color={colors.textMuted} />
        <AppText variant="caption" tone="muted" style={styles.flex}>
          {e.going === 0 ? w.beFirst : w.goingCount(e.going.toLocaleString('en-IN'))}
          {placesLeft !== null && !cancelled ? ` · ${full ? w.full : w.placesLeft(placesLeft)}` : ''}
          {w.by(e.organiser)}
        </AppText>
      </View>

      {e.description ? (
        <AppText variant="caption" tone="muted" style={styles.mt8}>
          {e.description}
        </AppText>
      ) : null}

      {cancelled ? (
        <AppText variant="caption" tone="danger" style={styles.mt8}>
          {w.cancelledNote(e.cancelNote)}
        </AppText>
      ) : null}

      {!cancelled ? (
        <View style={[styles.buttons, styles.mt12]}>
          {e.iAmGoing ? (
            <Button
              label={w.notGoingButton}
              icon="close"
              variant="secondary"
              size="sm"
              loading={busy === `no:${e.id}`}
              disabled={busy !== null}
              onPress={onNotGo}
            />
          ) : !started && !full ? (
            <Button
              label={w.goButton}
              icon="checkmark"
              size="sm"
              loading={busy === `go:${e.id}`}
              disabled={busy !== null}
              onPress={onGo}
            />
          ) : null}
          <Button
            label={w.directions}
            icon="navigate-outline"
            variant="ghost"
            size="sm"
            onPress={() => Linking.openURL(directionsUrl(e)).catch(() => undefined)}
          />
          <Button label={w.share} icon="share-social-outline" variant="ghost" size="sm" onPress={share} />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  mb12: { marginBottom: space.md },
});
