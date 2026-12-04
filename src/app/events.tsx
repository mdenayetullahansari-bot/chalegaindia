import React, { useCallback, useState } from 'react';
import { Linking, Share, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { supabase } from '@/lib/supabase';
import {
  CommunityEvent,
  cancelRsvp,
  categoryInfo,
  directionsUrl,
  listEvents,
  rsvp,
  shareText,
  whenLabel,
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
  if (!FEATURES.communityEvents) return <FeatureUnavailable title="Community events" />;
  return <Events />;
}

type Status = 'loading' | 'ready' | 'error' | 'signedOut';

function Events() {
  const router = useRouter();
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
      setMessage({ text: errorMessage(e, 'That didn’t work. Check your connection and try again.'), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const header = <ScreenHeader title="Community events" subtitle="Free health events near you" fallbackHref="/more" />;

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading events…" />
      </Screen>
    );
  }
  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="calendar-outline"
            title="Sign in to see events"
            message="Health camps, group walks, yoga and talks near you."
            actionLabel="Sign in"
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
          <ErrorState title="We couldn’t load events" message="Check your connection and try again." onRetry={load} />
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
          return `You’re going to “${e.title}”. See you there!`;
        })
      }
      onNotGo={() =>
        run(`no:${e.id}`, async () => {
          await cancelRsvp(e.id);
          return 'Okay, you’re not going.';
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
          <EmptyState icon="calendar-outline" title="No events yet" message="New health camps, walks and talks will appear here." />
        </Card>
      ) : null}

      {mine.length > 0 ? (
        <>
          <SectionHeader title="You’re going" />
          {mine.map(card)}
        </>
      ) : null}
      {others.length > 0 ? (
        <>
          <SectionHeader title={mine.length > 0 ? 'More events' : 'Coming up'} />
          {others.map(card)}
        </>
      ) : null}

      <Card variant="muted" style={styles.mt16}>
        <View style={styles.row}>
          <Ionicons name="shield-checkmark-outline" size={20} color={colors.textMuted} />
          <AppText variant="caption" tone="muted" style={styles.flex}>
            All events are free. Others only see how many people are going, never who.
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
  const cat = categoryInfo(e.category);
  const cancelled = e.status === 'cancelled';
  const started = new Date(e.startsAt).getTime() <= Date.now();
  const full = e.capacity !== null && e.going >= e.capacity;
  const placesLeft = e.capacity !== null ? Math.max(0, e.capacity - e.going) : null;

  const share = () => Share.share({ message: shareText(e) }).catch((err) => console.log('Share failed:', err));

  return (
    <Card style={styles.mb12}>
      <View style={styles.row}>
        <IconBadge name={cat.icon} tone={cancelled ? 'neutral' : 'primary'} />
        <View style={styles.flex}>
          <AppText variant="overline" tone="muted">
            {cat.label}
          </AppText>
          <AppText variant="bodyStrong">{e.title}</AppText>
        </View>
        {cancelled ? (
          <StatusPill label="Cancelled" tone="danger" />
        ) : e.iAmGoing ? (
          <StatusPill label="Going" tone="success" />
        ) : started ? (
          <StatusPill label="On now" tone="warning" />
        ) : null}
      </View>

      <View style={[styles.line, styles.mt12]}>
        <Ionicons name="time-outline" size={16} color={colors.textMuted} />
        <AppText variant="caption" style={styles.flex}>
          {whenLabel(e.startsAt, e.endsAt)}
        </AppText>
      </View>
      <View style={[styles.line, styles.mt4]}>
        <Ionicons name="location-outline" size={16} color={colors.textMuted} />
        <AppText variant="caption" style={styles.flex}>
          {e.venue}
          {e.address ? `, ${e.address}` : ''}
          {e.wardId ? ` · Ward ${e.wardId}` : ''}
        </AppText>
      </View>
      <View style={[styles.line, styles.mt4]}>
        <Ionicons name="people-outline" size={16} color={colors.textMuted} />
        <AppText variant="caption" tone="muted" style={styles.flex}>
          {e.going === 0 ? 'Be the first to say you’re going' : `${e.going.toLocaleString('en-IN')} going`}
          {placesLeft !== null && !cancelled ? ` · ${full ? 'Full' : `${placesLeft} ${placesLeft === 1 ? 'place' : 'places'} left`}` : ''}
          {` · by ${e.organiser}`}
        </AppText>
      </View>

      {e.description ? (
        <AppText variant="caption" tone="muted" style={styles.mt8}>
          {e.description}
        </AppText>
      ) : null}

      {cancelled ? (
        <AppText variant="caption" tone="danger" style={styles.mt8}>
          This event is cancelled{e.cancelNote ? `: ${e.cancelNote}` : '.'}
        </AppText>
      ) : null}

      {!cancelled ? (
        <View style={[styles.buttons, styles.mt12]}>
          {e.iAmGoing ? (
            <Button
              label="Not going"
              icon="close"
              variant="secondary"
              size="sm"
              loading={busy === `no:${e.id}`}
              disabled={busy !== null}
              onPress={onNotGo}
            />
          ) : !started && !full ? (
            <Button
              label="I’m going"
              icon="checkmark"
              size="sm"
              loading={busy === `go:${e.id}`}
              disabled={busy !== null}
              onPress={onGo}
            />
          ) : null}
          <Button
            label="Directions"
            icon="navigate-outline"
            variant="ghost"
            size="sm"
            onPress={() => Linking.openURL(directionsUrl(e)).catch(() => undefined)}
          />
          <Button label="Share" icon="share-social-outline" variant="ghost" size="sm" onPress={share} />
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
