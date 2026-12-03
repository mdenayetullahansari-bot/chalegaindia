import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { AdminOrder, getAdminOrders } from '@/services/adminOrderService';
import { AdminDeliveryPartner, assignAdminDeliveryJob, getAdminDeliveryPartners } from '@/services/adminDeliveryPartnerService';
import { notify } from '@/components/admin/adminDialogs';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles, humanize, money } from '@/components/admin/AdminParts';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, Stat, TextField, colors, radius, space } from '@/ui';

export default function AdminOrders() {
  const [o, setO] = useState<AdminOrder[]>([]);
  const [p, setP] = useState<AdminDeliveryPartner[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [assigning, setAssigning] = useState('');
  const [expanded, setExpanded] = useState('');
  const [query, setQuery] = useState('');

  const load = useCallback(async (r = false) => {
    try {
      r ? setRefreshing(true) : setLoading(true);
      setError('');
      const [orders, partners] = await Promise.all([getAdminOrders(), getAdminDeliveryPartners()]);
      setO(orders);
      setP(partners);
    } catch (e: any) {
      setError(e?.message || 'Could not load orders.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const assign = async (jobId: string, partnerId: string) => {
    try {
      setAssigning(jobId + partnerId);
      await assignAdminDeliveryJob(jobId, partnerId);
      setExpanded('');
      await load(true);
    } catch (e: any) {
      notify(e?.message || 'Could not assign delivery partner.');
    } finally {
      setAssigning('');
    }
  };

  const online = p.filter((x) => x.status === 'approved' && x.availability === 'online');
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return o;
    return o.filter((x) => [x.order_id, x.customer_name, x.customer_phone, x.area, x.pin].some((v) => (v ?? '').toLowerCase().includes(q)));
  }, [o, query]);
  const needsPartner = o.filter((x) => !!x.delivery_job_id && ['pending', 'offered'].includes(x.delivery_job_status || '')).length;

  const header = <ScreenHeader title="Orders & delivery" subtitle="Admin" fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading orders…" />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro eyebrow="Order control" title="All orders" subtitle="Customer, payment and delivery status in one view." />

      {error ? (
        <Card>
          <ErrorState title="Couldn’t load orders" message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label="Orders" icon="receipt" tone="primary" value={String(o.length)} />
            <Stat label="Need partner" icon="alert-circle" tone="warning" value={String(needsPartner)} />
            <Stat label="Partners online" icon="bicycle" tone="success" value={String(online.length)} />
          </View>

          <View style={styles.mt16}>
            <TextField label="Search" icon="search" value={query} onChangeText={setQuery} placeholder="Order ID, customer, phone, area or PIN" autoCorrect={false} autoCapitalize="none" />
          </View>

          {visible.length === 0 ? (
            <SoftEmpty text={o.length === 0 ? 'No orders yet.' : 'No orders match your search.'} />
          ) : (
            <View style={adminStyles.list}>
              {visible.map((x) => {
                const canAssign = !!x.delivery_job_id && ['pending', 'offered'].includes(x.delivery_job_status || '');
                const isOpen = expanded === x.id;
                return (
                  <Card key={x.id} style={canAssign ? styles.attention : undefined}>
                    <View style={adminStyles.head}>
                      <View style={adminStyles.flex}>
                        <AppText variant="bodyStrong" selectable>
                          {x.order_id}
                        </AppText>
                        <AppText variant="caption" tone="muted">
                          {new Date(x.created_at).toLocaleString('en-IN')}
                        </AppText>
                      </View>
                      <AdminStatus status={x.order_status} />
                    </View>
                    <View style={adminStyles.divider} />
                    <Field label="Customer" value={x.customer_name || '—'} />
                    <Field label="Phone" value={x.customer_phone || '—'} />
                    <Field label="Area / PIN" value={(x.area || '—') + ' / ' + (x.pin || '—')} />
                    <Field label="Total" value={money(x.total)} />
                    <Field label="Payment" value={humanize(x.payment_status) + ' · ' + (x.payment_method || '—')} />
                    {x.order_kind === 'pif_gift' ? (
                      <Field label="Delivery" value="Pay It Forward gift (delivered via Pay It Forward)" />
                    ) : (
                      <Field label="Delivery" value={x.delivery_job_status ? humanize(x.delivery_job_status) : 'Not created'} />
                    )}
                    {x.partner_name ? <Field label="Partner" value={x.partner_name + (x.partner_vehicle ? ' · ' + x.partner_vehicle : '')} /> : null}
                    {x.partner_earnings > 0 ? <Field label="Partner earns" value={money(x.partner_earnings)} /> : null}

                    {canAssign ? (
                      <>
                        <Button
                          label={isOpen ? 'Close' : 'Assign delivery partner'}
                          icon={isOpen ? 'close' : 'person-add'}
                          variant={isOpen ? 'secondary' : 'primary'}
                          size="sm"
                          fullWidth
                          onPress={() => setExpanded(isOpen ? '' : x.id)}
                          style={styles.mt12}
                        />
                        {isOpen ? (
                          <View style={[adminStyles.box, styles.mt8]}>
                            <AppText variant="overline" tone="muted">
                              Online partners
                            </AppText>
                            {online.length === 0 ? (
                              <AppText variant="caption" tone="muted" style={styles.mt8}>
                                No approved partner is online right now.
                              </AppText>
                            ) : (
                              online.map((partner) => {
                                const working = assigning === x.delivery_job_id! + partner.id;
                                return (
                                  <Pressable
                                    key={partner.id}
                                    disabled={!!assigning}
                                    onPress={() => assign(x.delivery_job_id!, partner.id)}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Assign ${partner.full_name}`}
                                    style={({ pressed }) => [styles.partner, pressed && styles.pressed, !!assigning && !working && styles.dim]}
                                  >
                                    <Ionicons name="bicycle" size={18} color={colors.success} />
                                    <View style={adminStyles.flex}>
                                      <AppText variant="bodyStrong">{partner.full_name}</AppText>
                                      <AppText variant="caption" tone="muted">
                                        {partner.vehicle_type}
                                        {partner.vehicle_number ? ' · ' + partner.vehicle_number : ''}
                                        {partner.city_area ? ' · ' + partner.city_area : ''}
                                      </AppText>
                                    </View>
                                    <AppText variant="caption" tone="primary" style={styles.bold}>
                                      {working ? 'Assigning…' : 'Assign'}
                                    </AppText>
                                  </Pressable>
                                );
                              })
                            )}
                          </View>
                        ) : null}
                      </>
                    ) : null}
                  </Card>
                );
              })}
            </View>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  bold: { fontWeight: '700' },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  attention: { borderColor: colors.warning, borderWidth: 1.5 },
  partner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.7 },
  dim: { opacity: 0.5 },
});
