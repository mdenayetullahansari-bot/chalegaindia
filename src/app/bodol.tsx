/**
 * Para Bodol (পাড়া বদল): browse things neighbours give away or swap, with
 * no money. My ward first, all Kolkata on a tap; My activity lists what you
 * posted and asked for.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { BodolThumb, ChipRow } from '@/components/bodol/BodolParts';
import { useT } from '@/lib/i18n';
import {
  BODOL_CATEGORIES,
  listBodolItems,
  listMyBodolActivity,
  type BodolActivity,
  type BodolCategory,
  type BodolListItem,
} from '@/services/bodolService';
import { getMyWardId } from '@/services/skillsService';
import { AppText, Button, Card, EmptyState, ErrorState, LoadingState, Screen, ScreenHeader, StatusPill, TextField, colors, space } from '@/ui';

type View_ = 'browse' | 'mine';

export default function BodolScreen() {
  const w = useT().bodol;
  const router = useRouter();
  const [tab, setTab] = useState<View_>('browse');
  const [scope, setScope] = useState<'ward' | 'all'>('ward');
  const [category, setCategory] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<BodolListItem[]>([]);
  const [mine, setMine] = useState<BodolActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [hasWard, setHasWard] = useState(true);

  useEffect(() => {
    getMyWardId()
      .then((ward) => setHasWard(ward !== null))
      .catch(() => undefined);
  }, []);

  // Search after the person stops typing.
  useEffect(() => {
    const id = setTimeout(() => setQuery(search.trim()), 400);
    return () => clearTimeout(id);
  }, [search]);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      if (tab === 'mine') {
        setMine(await listMyBodolActivity());
      } else {
        setItems(
          await listBodolItems({
            scope,
            category: category === 'all' ? null : (category as BodolCategory),
            search: query,
          }),
        );
      }
    } catch (e) {
      console.warn('[BODOL] Load failed:', e);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [tab, scope, category, query]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const open = (id: string) => router.push({ pathname: '/bodol-item', params: { id } });
  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/para" />;

  const categoryOptions = [{ key: 'all', label: w.all }, ...BODOL_CATEGORIES.map((c) => ({ key: c, label: w.categories[c] ?? c }))];
  const showWardNote = scope === 'ward' && !hasWard;

  const body = () => {
    if (loading) return <LoadingState label={w.loading} />;
    if (failed) {
      return (
        <Card>
          <ErrorState title={w.errorTitle} message={w.errorBody} onRetry={load} />
        </Card>
      );
    }
    if (tab === 'mine') {
      if (mine.length === 0) {
        return (
          <Card>
            <EmptyState icon="swap-horizontal" title={w.mineEmptyTitle} message={w.mineEmptyBody} />
          </Card>
        );
      }
      return (
        <Card padded={false}>
          {mine.map((a, i) => (
            <Pressable key={`${a.role}-${a.id}`} onPress={() => open(a.id)} accessibilityRole="button" style={[styles.row, i > 0 && styles.divider]}>
              <BodolThumb url={a.photoUrl} category="other" size={52} />
              <View style={styles.flex}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {a.title}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {a.role === 'owner' ? `${w.roleOwner} · ${w.askers(a.requestCount)}` : w.roleRequester}
                </AppText>
              </View>
              <StatusPill
                label={a.role === 'requester' && a.chosenIsMe && a.status !== 'given' ? w.chosenYou : (w.statuses[a.status] ?? a.status)}
                tone={a.status === 'given' ? 'success' : a.status === 'promised' ? 'points' : 'primary'}
              />
            </Pressable>
          ))}
        </Card>
      );
    }
    if (items.length === 0) {
      return (
        <Card>
          <EmptyState icon="gift-outline" title={w.emptyTitle} message={w.emptyBody} />
        </Card>
      );
    }
    return (
      <Card padded={false}>
        {items.map((it, i) => (
          <Pressable key={it.id} onPress={() => open(it.id)} accessibilityRole="button" style={[styles.row, i > 0 && styles.divider]}>
            <BodolThumb url={it.photoUrl} category={it.category} size={64} />
            <View style={styles.flex}>
              <AppText variant="bodyStrong" numberOfLines={2}>
                {it.title}
              </AppText>
              <AppText variant="caption" tone={it.mode === 'free' ? 'success' : 'primary'} numberOfLines={1}>
                {it.mode === 'free' ? w.free : w.swapFor(it.wants)}
              </AppText>
              <AppText variant="caption" tone="muted" numberOfLines={1}>
                {`${w.conditions[it.condition] ?? it.condition} · ${w.by(it.ownerName)}`}
              </AppText>
            </View>
            {it.requested ? <StatusPill label={w.asked} tone="points" /> : null}
          </Pressable>
        ))}
      </Card>
    );
  };

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card variant="hero" style={styles.gap}>
        <AppText variant="subheading" tone="onDark">
          {w.heroTitle}
        </AppText>
        <AppText tone="onDarkMuted">{w.heroBody}</AppText>
        <Button label={w.post} icon="add-circle" onPress={() => router.push('/bodol-post')} />
      </Card>

      <View style={styles.section}>
        <ChipRow
          scroll={false}
          options={[
            { key: 'browse', label: w.browse },
            { key: 'mine', label: w.mine },
          ]}
          value={tab}
          onChange={(k) => {
            setLoading(true);
            setTab(k as View_);
          }}
        />
      </View>

      {tab === 'browse' ? (
        <View style={styles.filters}>
          <ChipRow
            scroll={false}
            options={[
              { key: 'ward', label: w.myWard },
              { key: 'all', label: w.allCity },
            ]}
            value={scope}
            onChange={(k) => setScope(k as 'ward' | 'all')}
          />
          <ChipRow options={categoryOptions} value={category} onChange={setCategory} />
          <TextField label={w.search} value={search} onChangeText={setSearch} placeholder={w.searchPlaceholder} icon="search" returnKeyType="search" />
          {showWardNote ? (
            <AppText variant="caption" tone="muted">
              {w.noWardNote}
            </AppText>
          ) : null}
        </View>
      ) : null}

      {body()}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  section: { marginTop: space.lg },
  filters: { marginTop: space.md, gap: space.md, marginBottom: space.md },
  flex: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
