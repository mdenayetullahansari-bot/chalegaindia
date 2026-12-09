import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { supabase } from '@/lib/supabase';
import { getStrings, useT } from '@/lib/i18n';
import { AdminIntro, SoftEmpty, adminStyles } from '@/components/admin/AdminParts';
import { AppText, Card, ErrorState, LoadingState, Screen, ScreenHeader, TextField, colors, radius, space } from '@/ui';

type Customer = { id: string; full_name: string | null; username: string | null; area: string | null; ward_id: number | null; points: number; created_at: string };

export default function AdminCustomers() {
  const w = useT().adminCustomers;
  const [c, setC] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  const load = useCallback(async (r = false) => {
    try {
      if (r) setRefreshing(true);
      else setLoading(true);
      setError('');
      const { data, error } = await supabase.rpc('get_admin_customers');
      if (error) throw error;
      setC((data || []) as Customer[]);
    } catch (e: any) {
      setError(e?.message || getStrings().adminCustomers.loadFailed);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return c;
    return c.filter((x) =>
      [x.full_name, x.username, x.area].some((v) => (v ?? '').toLowerCase().includes(q)),
    );
  }, [c, query]);

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro eyebrow={w.eyebrow} title={w.title} subtitle={w.count(c.length.toLocaleString('en-IN'))} />

      {error ? (
        <Card>
          <ErrorState title={w.loadError} message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <TextField label={w.search} icon="search" value={query} onChangeText={setQuery} placeholder={w.searchPlaceholder} autoCorrect={false} autoCapitalize="none" />
          {visible.length === 0 ? (
            <SoftEmpty text={c.length === 0 ? w.none : w.noMatch} />
          ) : (
            <Card padded={false}>
              {visible.map((x, i) => (
                <View key={x.id} style={[styles.row, i > 0 && styles.divider]}>
                  <View style={styles.avatar}>
                    <Ionicons name="person" size={18} color={colors.primary} />
                  </View>
                  <View style={adminStyles.flex}>
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {x.full_name || x.username || w.unnamed}
                    </AppText>
                    <AppText variant="caption" tone="muted" numberOfLines={1}>
                      {x.username ? '@' + x.username + ' · ' : ''}
                      {x.area || w.noArea} · {w.ward(x.ward_id ?? '—')}
                    </AppText>
                  </View>
                  <AppText variant="caption" tone="points" style={styles.bold}>
                    {w.points(Number(x.points || 0).toLocaleString('en-IN'))}
                  </AppText>
                </View>
              ))}
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  bold: { fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  avatar: { width: 36, height: 36, borderRadius: radius.pill, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
});
