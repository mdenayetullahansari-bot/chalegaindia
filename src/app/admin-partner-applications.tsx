import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AdminPartnerApplication, getAdminPartnerApplications, setAdminPartnerApplicationStatus } from '@/services/adminPartnerApplicationService';
import { notify } from '@/components/admin/adminDialogs';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles, humanize } from '@/components/admin/AdminParts';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, Stat, space } from '@/ui';

export default function AdminPartnerApplications() {
  const [a, setA] = useState<AdminPartnerApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');

  const load = useCallback(async (r = false) => {
    try {
      r ? setRefreshing(true) : setLoading(true);
      setError('');
      setA(await getAdminPartnerApplications());
    } catch (e: any) {
      setError(e?.message || 'Could not load applications.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const change = async (id: string, status: 'pending' | 'approved' | 'rejected' | 'contacted' | 'closed') => {
    try {
      setWorking(id + status);
      await setAdminPartnerApplicationStatus(id, status);
      await load(true);
    } catch (e: any) {
      notify(e?.message || 'Could not update application.');
    } finally {
      setWorking('');
    }
  };

  const header = <ScreenHeader title="Partner applications" subtitle="Admin" fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading partner applications…" />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro eyebrow="Partner pipeline" title="Applications" subtitle="Businesses and organisations that want to partner with Chalega." />

      {error ? (
        <Card>
          <ErrorState title="Couldn’t load applications" message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label="Pending" icon="time" tone="warning" value={String(a.filter((x) => x.status === 'pending').length)} />
            <Stat label="Total" icon="briefcase" tone="info" value={String(a.length)} />
          </View>
          <View style={[adminStyles.list, styles.mt16]}>
            {a.length === 0 ? (
              <SoftEmpty text="No applications yet." />
            ) : (
              a.map((x) => (
                <Card key={x.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">{x.business_name}</AppText>
                      <AppText variant="caption" tone="muted">
                        {humanize(x.partnership_type)}
                      </AppText>
                    </View>
                    <AdminStatus status={x.status} />
                  </View>
                  <View style={adminStyles.divider} />
                  <Field label="Contact" value={x.contact_name} />
                  <Field label="Email" value={x.email} />
                  <Field label="Phone" value={x.phone} />
                  <Field label="Area" value={x.city_area || 'Not provided'} />
                  {x.message ? (
                    <View style={[adminStyles.box, styles.mt8]}>
                      <AppText variant="caption">{x.message}</AppText>
                    </View>
                  ) : null}
                  <View style={adminStyles.actions}>
                    {x.status !== 'contacted' ? (
                      <Button label="Contacted" size="sm" variant="secondary" icon="call-outline" disabled={!!working} loading={working === x.id + 'contacted'} onPress={() => change(x.id, 'contacted')} />
                    ) : null}
                    {x.status !== 'approved' ? (
                      <Button label="Approve" size="sm" icon="checkmark" disabled={!!working} loading={working === x.id + 'approved'} onPress={() => change(x.id, 'approved')} />
                    ) : null}
                    {x.status !== 'rejected' ? (
                      <Button label="Reject" size="sm" variant="danger" disabled={!!working} loading={working === x.id + 'rejected'} onPress={() => change(x.id, 'rejected')} />
                    ) : null}
                  </View>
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
  mt8: { marginTop: space.sm },
  mt16: { marginTop: space.lg },
});
