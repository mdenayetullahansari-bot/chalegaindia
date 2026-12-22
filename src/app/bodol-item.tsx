/**
 * Para Bodol item. Neighbours ask for it; the owner chooses one person, and
 * only then do the two see each other's phone number. The owner marks it
 * given and earns points (three gifts a day count).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { confirmAction, notify } from '@/components/admin/adminDialogs';
import { BodolThumb } from '@/components/bodol/BodolParts';
import { getStrings, useT } from '@/lib/i18n';
import {
  cancelBodolRequest,
  chooseBodolRequester,
  cleanPhone,
  getBodolItem,
  markBodolGiven,
  removeBodolItem,
  reportBodolItem,
  requestBodolItem,
  type BodolItem,
} from '@/services/bodolService';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, StatusPill, TextField, colors, radius, space } from '@/ui';

const PHONE_KEY = 'bodol.phone.v1';
const b = () => getStrings().bodol;

function messageOf(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'object' && e && 'message' in e) return String((e as { message: unknown }).message);
  return '';
}

function ContactButtons({ phone }: { phone: string }) {
  const w = useT().bodol;
  return (
    <View style={styles.contact}>
      <Button label={w.call} icon="call" size="sm" onPress={() => Linking.openURL(`tel:+91${phone}`).catch(() => undefined)} />
      <Button
        label={w.whatsapp}
        icon="logo-whatsapp"
        size="sm"
        variant="secondary"
        onPress={() => Linking.openURL(`https://wa.me/91${phone}`).catch(() => undefined)}
      />
      <AppText variant="bodyStrong" selectable>
        {`+91 ${phone}`}
      </AppText>
    </View>
  );
}

export default function BodolItemScreen() {
  const w = useT().bodol;
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const itemId = typeof id === 'string' ? id : '';
  const [item, setItem] = useState<BodolItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');

  useEffect(() => {
    AsyncStorage.getItem(PHONE_KEY)
      .then((v) => {
        if (v) setPhone((p) => p || v);
      })
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    if (!itemId) {
      setFailed(true);
      setLoading(false);
      return;
    }
    setFailed(false);
    try {
      setItem(await getBodolItem(itemId));
    } catch (e) {
      console.warn('[BODOL] Item load failed:', e);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [itemId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  /** Runs one action, then reloads. */
  const act = async (key: string, run: () => Promise<void>, fallback = b().actionFailed) => {
    setError('');
    try {
      setWorking(key);
      await run();
      await load();
    } catch (e) {
      console.warn('[BODOL] Action failed:', e);
      const msg = messageOf(e);
      setError(msg.includes('15 items') ? b().limitAsk : msg.includes('no longer available') ? b().gone : fallback);
    } finally {
      setWorking('');
    }
  };

  const ask = () => {
    const cleaned = cleanPhone(phone);
    if (!cleaned) return setError(b().phoneError);
    return act(
      'ask',
      async () => {
        await requestBodolItem(itemId, message.trim(), cleaned);
        AsyncStorage.setItem(PHONE_KEY, cleaned).catch(() => undefined);
        notify(b().askSent, b().title);
      },
      b().askFailed,
    );
  };

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/bodol" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.itemLoading} />
      </Screen>
    );
  }

  if (failed || !item) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title={w.itemErrorTitle} message={w.itemErrorBody} onRetry={load} />
        </Card>
      </Screen>
    );
  }

  const chosen = item.requests.find((r) => r.chosen);
  const busy = !!working;

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      {item.photoUrl ? (
        <Image source={{ uri: item.photoUrl }} style={styles.photo} contentFit="cover" transition={150} accessibilityLabel={item.title} />
      ) : (
        <View style={styles.noPhoto}>
          <BodolThumb url={null} category={item.category} size={120} />
        </View>
      )}

      <View style={styles.titleBlock}>
        <View style={styles.pills}>
          <StatusPill label={item.mode === 'free' ? w.free : w.modeSwap} tone={item.mode === 'free' ? 'success' : 'primary'} />
          <StatusPill label={w.categories[item.category] ?? item.category} />
          <StatusPill label={w.conditions[item.condition] ?? item.condition} />
          {item.status !== 'available' ? (
            <StatusPill label={w.statuses[item.status] ?? item.status} tone={item.status === 'given' ? 'success' : 'points'} />
          ) : null}
        </View>
        <AppText variant="title" accessibilityRole="header">
          {item.title}
        </AppText>
        {item.mode === 'swap' && item.wants ? <AppText tone="primary">{w.swapFor(item.wants)}</AppText> : null}
        <AppText variant="caption" tone="muted">
          {`${w.by(item.ownerName)} · ${w.askers(item.requestCount)}`}
        </AppText>
        {item.description ? <AppText style={styles.mtSm}>{item.description}</AppText> : null}
      </View>

      {item.hidden ? (
        <Card variant="muted" style={styles.mt}>
          <AppText variant="caption" tone="muted">
            {w.hiddenNote}
          </AppText>
        </Card>
      ) : null}

      {item.isMine ? (
        <>
          {item.status === 'given' ? (
            <Card variant="muted" style={styles.mt}>
              <AppText tone="success">{w.givenNote}</AppText>
            </Card>
          ) : null}

          {item.status === 'promised' && chosen ? (
            <Card style={[styles.gap, styles.mt]}>
              <AppText>{w.chosenBody(chosen.name)}</AppText>
              {chosen.phone ? <ContactButtons phone={chosen.phone} /> : null}
              <Button
                label={w.markGiven}
                icon="checkmark-done"
                loading={working === 'given'}
                disabled={busy}
                onPress={() =>
                  act('given', async () => {
                    const points = await markBodolGiven(item.id);
                    notify(b().givenDone(points), b().title);
                  })
                }
              />
              <Button
                label={w.undoChoice}
                variant="ghost"
                size="sm"
                disabled={busy}
                onPress={() => act('undo', () => chooseBodolRequester(item.id, null))}
              />
            </Card>
          ) : null}

          {item.status !== 'given' ? (
            <>
              <AppText variant="heading" accessibilityRole="header" style={styles.section}>
                {w.requestsTitle}
              </AppText>
              <Card padded={false}>
                {item.requests.length === 0 ? (
                  <View style={styles.row}>
                    <AppText variant="caption" tone="muted">
                      {w.noRequests}
                    </AppText>
                  </View>
                ) : (
                  item.requests.map((r, i) => (
                    <View key={r.requesterId} style={[styles.row, i > 0 && styles.divider]}>
                      <View style={styles.flex}>
                        <AppText variant="bodyStrong">{r.name}</AppText>
                        {r.message ? (
                          <AppText variant="caption" tone="muted">
                            {r.message}
                          </AppText>
                        ) : null}
                      </View>
                      {r.chosen ? (
                        <StatusPill label={w.chosen} tone="success" />
                      ) : (
                        <Button
                          label={w.choose}
                          size="sm"
                          variant="secondary"
                          loading={working === r.requesterId}
                          disabled={busy}
                          onPress={() => act(r.requesterId, () => chooseBodolRequester(item.id, r.requesterId))}
                        />
                      )}
                    </View>
                  ))
                )}
              </Card>
              <View style={styles.mt}>
                <Button
                  label={w.remove}
                  variant="danger"
                  icon="trash"
                  size="sm"
                  disabled={busy}
                  onPress={async () => {
                    if (!(await confirmAction(b().removeConfirm, b().remove))) return;
                    await act('remove', () => removeBodolItem(item.id));
                    router.back();
                  }}
                />
              </View>
            </>
          ) : null}
        </>
      ) : (
        <>
          {item.chosenIsMe && item.ownerPhone ? (
            <Card style={[styles.gap, styles.mt]}>
              <AppText variant="subheading">{w.yoursTitle}</AppText>
              <AppText>{w.yoursBody(item.ownerName)}</AppText>
              <ContactButtons phone={item.ownerPhone} />
            </Card>
          ) : item.myRequest ? (
            <Card style={[styles.gap, styles.mt]}>
              <AppText>{w.youAsked}</AppText>
              {item.status !== 'given' ? (
                <Button
                  label={w.cancelAsk}
                  variant="ghost"
                  size="sm"
                  loading={working === 'cancel'}
                  disabled={busy}
                  onPress={() => act('cancel', () => cancelBodolRequest(item.id))}
                />
              ) : null}
            </Card>
          ) : item.status === 'available' && !item.hidden ? (
            <Card style={[styles.gap, styles.mt]}>
              <AppText variant="bodyStrong">{w.askTitle}</AppText>
              <TextField
                label={w.askMessage}
                value={message}
                onChangeText={setMessage}
                maxLength={300}
                multiline
                placeholder={w.askMessagePlaceholder}
              />
              <TextField
                label={w.phone}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                maxLength={14}
                prefix="+91"
                hint={w.phoneHint}
              />
              <Button label={w.ask} icon="hand-right" loading={working === 'ask'} disabled={busy} onPress={ask} />
            </Card>
          ) : (
            <Card variant="muted" style={styles.mt}>
              <AppText variant="caption" tone="muted">
                {w.gone}
              </AppText>
            </Card>
          )}
        </>
      )}

      {error ? (
        <AppText tone="danger" style={styles.mt} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}

      <Card variant="muted" style={[styles.gap, styles.mt]}>
        <AppText variant="bodyStrong">{w.safetyTitle}</AppText>
        <AppText variant="caption" tone="muted">
          {w.safety}
        </AppText>
      </Card>

      {!item.isMine ? (
        <AppText
          variant="caption"
          tone="subtle"
          align="center"
          style={styles.mt}
          accessibilityRole="button"
          onPress={async () => {
            if (!(await confirmAction(b().reportConfirm, b().report))) return;
            await act('report', async () => {
              await reportBodolItem(item.id, '');
              notify(b().reported, b().title);
            });
          }}
        >
          {w.report}
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.lg, backgroundColor: colors.surfaceMuted },
  noPhoto: { alignItems: 'center', paddingVertical: space.md },
  titleBlock: { marginTop: space.lg, gap: space.xs },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginBottom: space.xs },
  gap: { gap: space.sm },
  mt: { marginTop: space.lg },
  mtSm: { marginTop: space.sm },
  section: { marginTop: space.xxl, marginBottom: space.md },
  flex: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  contact: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
});
