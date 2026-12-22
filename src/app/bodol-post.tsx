/**
 * Para Bodol: post something to give away or swap. A photo, what it is,
 * category, condition, free or swap, and a phone number that only the
 * chosen neighbour ever sees.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { BodolThumb, ChipRow } from '@/components/bodol/BodolParts';
import { getStrings, useT } from '@/lib/i18n';
import {
  BODOL_CATEGORIES,
  BODOL_CONDITIONS,
  cleanPhone,
  postBodolItem,
  uploadBodolPhoto,
  type BodolCategory,
  type BodolCondition,
  type BodolMode,
} from '@/services/bodolService';
import { chooseFromGallery, takePhoto, type PickResult } from '@/services/medicalDocumentsService';
import { AppText, Button, Card, RadioOption, Screen, ScreenHeader, TextField, space } from '@/ui';

const PHONE_KEY = 'bodol.phone.v1';
const b = () => getStrings().bodol;

function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : '';
  if (msg.includes('5 items')) return b().limitPost;
  if (msg.includes('30 items')) return b().limitActive;
  return b().postFailed;
}

export default function BodolPostScreen() {
  const w = useT().bodol;
  const router = useRouter();
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<BodolCategory>('books');
  const [condition, setCondition] = useState<BodolCondition>('good');
  const [mode, setMode] = useState<BodolMode>('free');
  const [wants, setWants] = useState('');
  const [phone, setPhone] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(PHONE_KEY)
      .then((v) => {
        if (v) setPhone((p) => p || v);
      })
      .catch(() => undefined);
  }, []);

  const applyPick = (result: PickResult) => {
    if ('image' in result) setPhotoUri(result.image.uri);
    else if ('denied' in result) setError(w.photoDenied);
  };

  const submit = async () => {
    setError('');
    if (title.trim().length < 3) return setError(w.titleError);
    const cleaned = cleanPhone(phone);
    if (!cleaned) return setError(w.phoneError);
    if (!agreed) return setError(w.agreeError);
    try {
      setSaving(true);
      let photoPath: string | null = null;
      if (photoUri) {
        try {
          photoPath = await uploadBodolPhoto(photoUri);
        } catch (e) {
          console.warn('[BODOL] Photo upload failed:', e);
          setError(w.uploadFailed);
          return;
        }
      }
      const id = await postBodolItem({
        title: title.trim(),
        description: description.trim(),
        category,
        condition,
        mode,
        wants: wants.trim(),
        photoPath,
        phone: cleaned,
      });
      AsyncStorage.setItem(PHONE_KEY, cleaned).catch(() => undefined);
      router.replace({ pathname: '/bodol-item', params: { id } });
    } catch (e) {
      console.warn('[BODOL] Post failed:', e);
      setError(friendlyError(e));
    } finally {
      setSaving(false);
    }
  };

  const header = <ScreenHeader title={w.postTitle} subtitle={w.subtitle} fallbackHref="/bodol" />;

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card style={styles.gap}>
        <AppText variant="overline" tone="muted">
          {w.photo}
        </AppText>
        <View style={styles.photoRow}>
          <BodolThumb url={photoUri} category={category} size={96} />
          <View style={styles.photoButtons}>
            <Button label={w.takePhoto} icon="camera" size="sm" variant="secondary" onPress={async () => applyPick(await takePhoto())} />
            <Button label={w.choosePhoto} icon="images" size="sm" variant="secondary" onPress={async () => applyPick(await chooseFromGallery())} />
            {photoUri ? <Button label={w.removePhoto} size="sm" variant="ghost" onPress={() => setPhotoUri(null)} /> : null}
          </View>
        </View>
        <AppText variant="caption" tone="muted">
          {w.photoHint}
        </AppText>
      </Card>

      <Card style={[styles.gap, styles.mt]}>
        <TextField label={w.itemTitle} value={title} onChangeText={setTitle} maxLength={80} placeholder={w.itemTitlePlaceholder} />
        <TextField
          label={w.description}
          value={description}
          onChangeText={setDescription}
          maxLength={500}
          multiline
          placeholder={w.descriptionPlaceholder}
        />
        <AppText variant="overline" tone="muted">
          {w.category}
        </AppText>
        <ChipRow
          scroll={false}
          options={BODOL_CATEGORIES.map((c) => ({ key: c, label: w.categories[c] ?? c }))}
          value={category}
          onChange={(k) => setCategory(k as BodolCategory)}
        />
        <AppText variant="overline" tone="muted" style={styles.mtSm}>
          {w.condition}
        </AppText>
        <ChipRow
          scroll={false}
          options={BODOL_CONDITIONS.map((c) => ({ key: c, label: w.conditions[c] ?? c }))}
          value={condition}
          onChange={(k) => setCondition(k as BodolCondition)}
        />
      </Card>

      <Card style={[styles.gap, styles.mt]}>
        <AppText variant="bodyStrong">{w.how}</AppText>
        <RadioOption icon="gift" title={w.modeFree} description={w.modeFreeSub} selected={mode === 'free'} onPress={() => setMode('free')} />
        <RadioOption icon="swap-horizontal" title={w.modeSwap} description={w.modeSwapSub} selected={mode === 'swap'} onPress={() => setMode('swap')} />
        {mode === 'swap' ? (
          <TextField label={w.wants} value={wants} onChangeText={setWants} maxLength={200} placeholder={w.wantsPlaceholder} />
        ) : null}
      </Card>

      <Card style={[styles.gap, styles.mt]}>
        <TextField
          label={w.phone}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          maxLength={14}
          prefix="+91"
          hint={w.phoneHint}
        />
      </Card>

      <Card variant="muted" style={[styles.gap, styles.mt]}>
        <AppText variant="bodyStrong">{w.rulesTitle}</AppText>
        <AppText variant="caption" tone="muted">
          {w.rules}
        </AppText>
        <RadioOption icon="shield-checkmark" title={w.agree} selected={agreed} onPress={() => setAgreed((a) => !a)} />
      </Card>

      {error ? (
        <AppText tone="danger" style={styles.mt} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}

      <View style={styles.mt}>
        <Button label={w.submit} icon="checkmark-circle" fullWidth loading={saving} onPress={submit} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  mt: { marginTop: space.lg },
  mtSm: { marginTop: space.sm },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  photoButtons: { flex: 1, gap: space.sm, alignItems: 'flex-start' },
});
