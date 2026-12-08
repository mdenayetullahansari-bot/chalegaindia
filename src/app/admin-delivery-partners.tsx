import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { getAdminDeliveryPayouts } from '@/services/adminService';
import { AdminDeliveryPartner, getAdminDeliveryPartners, setAdminDeliveryPartnerStatus } from '@/services/adminDeliveryPartnerService';
import { confirmAction, notify } from '@/components/admin/adminDialogs';
import { getStrings, useT } from '@/lib/i18n';
import { AdminIntro, AdminStatus, Field, adminStyles, humanize, money } from '@/components/admin/AdminParts';
import { AppText, Button, Card, EmptyState, ErrorState, LoadingState, Screen, ScreenHeader, Stat, colors, radius, space } from '@/ui';

/** Text for messages from handlers, read when they show. */
const ap = () => getStrings().adminPartners;

export default function AdminDeliveryPartners() {
  const t = useT();
  const w = t.adminPartners;
  const vehicles = t.courier.vehicles as Record<string, string>;
  const availabilityName = (a: string | null | undefined) =>
    a === 'busy' ? w.busy : t.adminShared.status[String(a ?? '')] ?? humanize(a);
  const [partners, setPartners] = useState<AdminDeliveryPartner[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [action, setAction] = useState('');
  const [pendingPayoutByPartner, setPendingPayoutByPartner] = useState<Record<string, number>>({});

  const load = useCallback(async (refresh = false) => {
    try {
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError('');
      const [partnerRows, payoutRows] = await Promise.all([getAdminDeliveryPartners(), getAdminDeliveryPayouts()]);
      const pendingByPartner = payoutRows.reduce<Record<string, number>>((acc, payout) => {
        if (payout.status === 'pending') {
          acc[payout.partner_id] = (acc[payout.partner_id] || 0) + Number(payout.amount || 0);
        }
        return acc;
      }, {});
      setPendingPayoutByPartner(pendingByPartner);
      setPartners(partnerRows);
    } catch (e: any) {
      setError(e?.message || ap().loadFailed);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const changeStatus = async (partner: AdminDeliveryPartner, status: 'approved' | 'suspended' | 'rejected') => {
    const message =
      status === 'approved'
        ? ap().approveConfirm
        : status === 'suspended'
          ? ap().suspendConfirm
          : ap().rejectConfirm;
    // Previously window.confirm, which crashes on native; confirmAction keeps it on web.
    if (!(await confirmAction(message))) return;

    try {
      setAction(partner.id + status);
      await setAdminDeliveryPartnerStatus(partner.id, status);
      await load(true);
    } catch (e: any) {
      notify(e?.message || ap().updateFailed);
    } finally {
      setAction('');
    }
  };

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  const pending = partners.filter((p) => p.status === 'pending').length;
  const approved = partners.filter((p) => p.status === 'approved').length;
  const online = partners.filter((p) => p.status === 'approved' && p.availability === 'online').length;

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro eyebrow={w.eyebrow} title={w.title} subtitle={w.introSub} />

      {error ? (
        <Card>
          <ErrorState title={w.loadError} message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label={w.pending} icon="time" tone="warning" value={String(pending)} />
            <Stat label={w.approved} icon="checkmark-circle" tone="success" value={String(approved)} />
            <Stat label={w.online} icon="radio" tone="primary" value={String(online)} />
          </View>

          <View style={[adminStyles.list, styles.mt16]}>
            {partners.length === 0 ? (
              <Card>
                <EmptyState icon="people-outline" title={w.noneTitle} message={w.noneBody} />
              </Card>
            ) : (
              partners.map((partner) => {
                const busy = action.startsWith(partner.id);
                return (
                  <Card key={partner.id}>
                    <View style={adminStyles.head}>
                      <View style={styles.avatar}>
                        <Ionicons name="person" size={20} color={colors.primary} />
                      </View>
                      <View style={adminStyles.flex}>
                        <AppText variant="subheading">{partner.full_name}</AppText>
                        <AppText variant="caption" tone="muted" selectable>
                          {partner.email || w.noEmail} · {partner.phone || w.noPhone}
                        </AppText>
                      </View>
                      <AdminStatus status={partner.status} />
                    </View>
                    <View style={adminStyles.divider} />
                    <Field label={w.vehicle} value={vehicles[partner.vehicle_type] ?? humanize(partner.vehicle_type)} />
                    <Field label={w.number} value={partner.vehicle_number || '—'} />
                    <Field label={w.area} value={partner.city_area || '—'} />
                    <Field label={w.availability} value={availabilityName(partner.availability)} />
                    <Field label={w.delivered} value={String(partner.delivered_jobs_count)} />
                    <Field label={w.pendingPayout} value={money(Number(pendingPayoutByPartner[partner.id] || 0))} />

                    <View style={adminStyles.actions}>
                      {partner.status !== 'approved' ? (
                        <Button
                          label={partner.status === 'pending' ? w.approve : w.reapprove}
                          size="sm"
                          icon="checkmark"
                          disabled={busy}
                          loading={action === partner.id + 'approved'}
                          onPress={() => changeStatus(partner, 'approved')}
                        />
                      ) : null}
                      {partner.status === 'approved' ? (
                        <Button
                          label={w.suspend}
                          size="sm"
                          variant="secondary"
                          icon="pause"
                          disabled={busy}
                          loading={action === partner.id + 'suspended'}
                          onPress={() => changeStatus(partner, 'suspended')}
                        />
                      ) : null}
                      {partner.status !== 'rejected' && partner.status !== 'approved' ? (
                        <Button
                          label={w.reject}
                          size="sm"
                          variant="danger"
                          disabled={busy}
                          loading={action === partner.id + 'rejected'}
                          onPress={() => changeStatus(partner, 'rejected')}
                        />
                      ) : null}
                    </View>
                  </Card>
                );
              })
            )}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  mt16: { marginTop: space.lg },
  avatar: { width: 40, height: 40, borderRadius: radius.pill, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
});
