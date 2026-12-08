import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AdminCommunityGrower,
  AdminCommunityListing,
  AdminCommunityEarning,
  getAdminCommunityGrowers,
  getAdminCommunityListings,
  getAdminCommunityEarnings,
  setAdminCommunityGrowerStatus,
  setAdminCommunityListingStatus,
  markAdminCommunityEarningPaid,
} from '@/services/adminCommunityService';
import { confirmAction, notify } from '@/components/admin/adminDialogs';
import { getStrings, useT } from '@/lib/i18n';
import { AdminIntro, AdminStatus, SoftEmpty, adminStyles, humanize, money } from '@/components/admin/AdminParts';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, SectionHeader, Stat, space } from '@/ui';

/** Text for messages from handlers, read when they show. */
const ac = () => getStrings().adminCommunity;

export default function AdminCommunity() {
  const t = useT();
  const w = t.adminCommunity;
  const [g, setG] = useState<AdminCommunityGrower[]>([]);
  const [l, setL] = useState<AdminCommunityListing[]>([]);
  const [e, setE] = useState<AdminCommunityEarning[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [action, setAction] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [a, b, c] = await Promise.all([getAdminCommunityGrowers(), getAdminCommunityListings(), getAdminCommunityEarnings()]);
      setG(a);
      setL(b);
      setE(c);
    } catch (x: any) {
      setError(x?.message || ac().loadFailed);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const grower = async (x: AdminCommunityGrower, status: 'active' | 'rejected') => {
    if (!(await confirmAction(status === 'active' ? ac().approveGrower : ac().rejectGrower))) return;
    setAction(x.id);
    try {
      await setAdminCommunityGrowerStatus(x.id, status);
      await load();
    } catch (err: any) {
      notify(err?.message || ac().growerFailed);
    } finally {
      setAction('');
    }
  };

  const listing = async (x: AdminCommunityListing, status: 'approved' | 'rejected') => {
    const message =
      status === 'rejected'
        ? ac().rejectListing
        : x.status === 'sold_out'
          ? ac().republishListing
          : ac().approveListing;
    if (!(await confirmAction(message))) return;
    setAction(x.id);
    try {
      await setAdminCommunityListingStatus(x.id, status);
      await load();
    } catch (err: any) {
      notify(err?.message || ac().listingFailed);
    } finally {
      setAction('');
    }
  };

  const pay = async (x: AdminCommunityEarning) => {
    if (!(await confirmAction(ac().payConfirm(Number(x.gross_sale).toLocaleString('en-IN')), ac().markPaid))) return;
    setAction(x.id);
    try {
      await markAdminCommunityEarningPaid(x.id);
      await load();
    } catch (err: any) {
      notify(err?.message || ac().payFailed);
    } finally {
      setAction('');
    }
  };

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/admin" />;

  if (loading && g.length === 0 && l.length === 0) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  const eligibleE = e.filter((x) => x.status === 'eligible');
  const paidE = e.filter((x) => x.status === 'paid');

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={false} onRefresh={load}>
      <AdminIntro eyebrow={w.eyebrow} title={w.introTitle} subtitle={w.introSub} />

      {error ? (
        <Card>
          <ErrorState title={w.loadError} message={error} onRetry={load} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label={w.growers} icon="people" tone="success" value={String(g.length)} />
            <Stat label={w.growerReview} icon="time" tone="warning" value={String(g.filter((x) => x.status === 'pending').length)} />
            <Stat label={w.listingReview} icon="pricetags" tone="warning" value={String(l.filter((x) => x.status === 'pending').length)} />
          </View>

          {/* Listings */}
          <SectionHeader title={w.listingsTitle} />
          {l.length === 0 ? (
            <SoftEmpty text={w.noListings} />
          ) : (
            <View style={adminStyles.list}>
              {l.map((x) => (
                <Card key={x.id}>
                  <View style={adminStyles.head}>
                    <AppText style={styles.emoji}>{x.emoji}</AppText>
                    <View style={adminStyles.flex}>
                      <AppText variant="bodyStrong">{x.title}</AppText>
                      <AppText variant="caption" tone="muted">
                        {x.grower_display_name}
                        {x.locality ? ' · ' + x.locality : ''}
                      </AppText>
                      <AppText variant="caption" tone="muted">
                        {money(Number(x.price))} / {x.unit} · {w.available(x.quantity_available)}
                      </AppText>
                    </View>
                    <AdminStatus status={x.status} />
                  </View>
                  {x.status === 'pending' || (x.status === 'sold_out' && x.quantity_available > 0) ? (
                    <View style={adminStyles.actions}>
                      {x.status === 'pending' ? (
                        <>
                          <Button label={w.approveListingButton} size="sm" icon="checkmark" disabled={!!action} loading={action === x.id} onPress={() => listing(x, 'approved')} />
                          <Button label={w.reject} size="sm" variant="danger" disabled={!!action} onPress={() => listing(x, 'rejected')} />
                        </>
                      ) : (
                        <Button label={w.republishButton} size="sm" icon="refresh" disabled={!!action} loading={action === x.id} onPress={() => listing(x, 'approved')} />
                      )}
                    </View>
                  ) : null}
                </Card>
              ))}
            </View>
          )}

          {/* Growers */}
          <SectionHeader title={w.growersTitle} />
          {g.length === 0 ? (
            <SoftEmpty text={w.noGrowers} />
          ) : (
            <View style={adminStyles.list}>
              {g.map((x) => (
                <Card key={x.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="bodyStrong">{x.display_name}</AppText>
                      <AppText variant="caption" tone="muted">
                        {x.locality || 'Kolkata'} · {t.grower.spaces[x.space_type] ?? humanize(x.space_type)} · {w.listingCount(x.listing_count)}
                      </AppText>
                    </View>
                    <AdminStatus status={x.status} />
                  </View>
                  {x.status === 'pending' ? (
                    <View style={adminStyles.actions}>
                      <Button label={w.approve} size="sm" icon="checkmark" disabled={!!action} loading={action === x.id} onPress={() => grower(x, 'active')} />
                      <Button label={w.reject} size="sm" variant="danger" disabled={!!action} onPress={() => grower(x, 'rejected')} />
                    </View>
                  ) : null}
                </Card>
              ))}
            </View>
          )}

          {/* Earnings */}
          <SectionHeader title={w.earningsTitle} />
          <View style={adminStyles.statRow}>
            <Stat label={w.eligible} icon="time" tone="warning" value={String(eligibleE.length)} />
            <Stat label={w.readyToPay} icon="cash" tone="points" value={money(eligibleE.reduce((a, x) => a + Number(x.gross_sale || 0), 0))} />
            <Stat label={w.paid} icon="checkmark-done" tone="success" value={money(paidE.reduce((a, x) => a + Number(x.gross_sale || 0), 0))} />
          </View>
          <View style={[adminStyles.list, styles.mt12]}>
            {e.length === 0 ? (
              <SoftEmpty text={w.noEarnings} />
            ) : (
              e.map((x) => (
                <Card key={x.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="bodyStrong">
                        {money(Number(x.gross_sale))} · {x.grower_display_name || w.growerFallback}
                      </AppText>
                      <AppText variant="caption" tone="muted" selectable>
                        {w.earningLine(x.order_id, x.listing_title || w.listingFallback, x.quantity)}
                      </AppText>
                    </View>
                    <AdminStatus status={x.status} />
                  </View>
                  {x.status === 'eligible' ? (
                    <Button label={w.markGrowerPaid} size="sm" icon="cash-outline" fullWidth disabled={!!action} loading={action === x.id} onPress={() => pay(x)} style={styles.mt12} />
                  ) : null}
                </Card>
              ))
            )}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  mt12: { marginTop: space.md },
  emoji: { fontSize: 24, lineHeight: 30 },
});
