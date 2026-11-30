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
import { AdminIntro, AdminStatus, SoftEmpty, adminStyles, humanize, money } from '@/components/admin/AdminParts';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, SectionHeader, Stat, space } from '@/ui';

export default function AdminCommunity() {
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
      setError(x?.message || 'Could not load community marketplace.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const grower = async (x: AdminCommunityGrower, status: 'active' | 'rejected') => {
    if (!(await confirmAction(status === 'active' ? 'Approve this community grower?' : 'Reject this grower?'))) return;
    setAction(x.id);
    try {
      await setAdminCommunityGrowerStatus(x.id, status);
      await load();
    } catch (err: any) {
      notify(err?.message || 'Could not update grower.');
    } finally {
      setAction('');
    }
  };

  const listing = async (x: AdminCommunityListing, status: 'approved' | 'rejected') => {
    const message =
      status === 'rejected'
        ? 'Reject this listing?'
        : x.status === 'sold_out'
          ? 'Republish this listing for customers?'
          : 'Approve this listing for customers?';
    if (!(await confirmAction(message))) return;
    setAction(x.id);
    try {
      await setAdminCommunityListingStatus(x.id, status);
      await load();
    } catch (err: any) {
      notify(err?.message || 'Could not update listing.');
    } finally {
      setAction('');
    }
  };

  const pay = async (x: AdminCommunityEarning) => {
    if (!(await confirmAction(`Mark ₹${Number(x.gross_sale).toLocaleString('en-IN')} grower earning as PAID?`, 'Mark paid'))) return;
    setAction(x.id);
    try {
      await markAdminCommunityEarningPaid(x.id);
      await load();
    } catch (err: any) {
      notify(err?.message || 'Could not mark grower earning paid.');
    } finally {
      setAction('');
    }
  };

  const header = <ScreenHeader title="Community growers" subtitle="Admin" fallbackHref="/admin" />;

  if (loading && g.length === 0 && l.length === 0) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading community marketplace…" />
      </Screen>
    );
  }

  const eligibleE = e.filter((x) => x.status === 'eligible');
  const paidE = e.filter((x) => x.status === 'paid');

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={false} onRefresh={load}>
      <AdminIntro eyebrow="GardenVerse operations" title="Growers & listings" subtitle="Approve residents and what they grow before customers can buy it." />

      {error ? (
        <Card>
          <ErrorState title="Couldn’t load the community marketplace" message={error} onRetry={load} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label="Growers" icon="people" tone="success" value={String(g.length)} />
            <Stat label="Grower review" icon="time" tone="warning" value={String(g.filter((x) => x.status === 'pending').length)} />
            <Stat label="Listing review" icon="pricetags" tone="warning" value={String(l.filter((x) => x.status === 'pending').length)} />
          </View>

          {/* Listings */}
          <SectionHeader title="Product listings" />
          {l.length === 0 ? (
            <SoftEmpty text="No community listings yet." />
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
                        {money(Number(x.price))} / {x.unit} · {x.quantity_available} available
                      </AppText>
                    </View>
                    <AdminStatus status={x.status} />
                  </View>
                  {x.status === 'pending' || (x.status === 'sold_out' && x.quantity_available > 0) ? (
                    <View style={adminStyles.actions}>
                      {x.status === 'pending' ? (
                        <>
                          <Button label="Approve listing" size="sm" icon="checkmark" disabled={!!action} loading={action === x.id} onPress={() => listing(x, 'approved')} />
                          <Button label="Reject" size="sm" variant="danger" disabled={!!action} onPress={() => listing(x, 'rejected')} />
                        </>
                      ) : (
                        <Button label="Republish listing" size="sm" icon="refresh" disabled={!!action} loading={action === x.id} onPress={() => listing(x, 'approved')} />
                      )}
                    </View>
                  ) : null}
                </Card>
              ))}
            </View>
          )}

          {/* Growers */}
          <SectionHeader title="Resident growers" />
          {g.length === 0 ? (
            <SoftEmpty text="No community growers yet." />
          ) : (
            <View style={adminStyles.list}>
              {g.map((x) => (
                <Card key={x.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="bodyStrong">{x.display_name}</AppText>
                      <AppText variant="caption" tone="muted">
                        {x.locality || 'Kolkata'} · {humanize(x.space_type)} · {x.listing_count} listings
                      </AppText>
                    </View>
                    <AdminStatus status={x.status} />
                  </View>
                  {x.status === 'pending' ? (
                    <View style={adminStyles.actions}>
                      <Button label="Approve" size="sm" icon="checkmark" disabled={!!action} loading={action === x.id} onPress={() => grower(x, 'active')} />
                      <Button label="Reject" size="sm" variant="danger" disabled={!!action} onPress={() => grower(x, 'rejected')} />
                    </View>
                  ) : null}
                </Card>
              ))}
            </View>
          )}

          {/* Earnings */}
          <SectionHeader title="Grower earnings" />
          <View style={adminStyles.statRow}>
            <Stat label="Eligible" icon="time" tone="warning" value={String(eligibleE.length)} />
            <Stat label="Ready to pay" icon="cash" tone="points" value={money(eligibleE.reduce((a, x) => a + Number(x.gross_sale || 0), 0))} />
            <Stat label="Paid" icon="checkmark-done" tone="success" value={money(paidE.reduce((a, x) => a + Number(x.gross_sale || 0), 0))} />
          </View>
          <View style={[adminStyles.list, styles.mt12]}>
            {e.length === 0 ? (
              <SoftEmpty text="No grower earnings yet." />
            ) : (
              e.map((x) => (
                <Card key={x.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="bodyStrong">
                        {money(Number(x.gross_sale))} · {x.grower_display_name || 'Community grower'}
                      </AppText>
                      <AppText variant="caption" tone="muted" selectable>
                        Order {x.order_id} · {x.listing_title || 'Community listing'} · Qty {x.quantity}
                      </AppText>
                    </View>
                    <AdminStatus status={x.status} />
                  </View>
                  {x.status === 'eligible' ? (
                    <Button label="Mark grower paid" size="sm" icon="cash-outline" fullWidth disabled={!!action} loading={action === x.id} onPress={() => pay(x)} style={styles.mt12} />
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
