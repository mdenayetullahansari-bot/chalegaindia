import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AdminPartnerApplication, getAdminPartnerApplications, setAdminPartnerApplicationStatus } from '@/services/adminPartnerApplicationService';
import { notify } from '@/components/admin/adminDialogs';
import { getStrings, useT } from '@/lib/i18n';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles, humanize } from '@/components/admin/AdminParts';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, Stat, space } from '@/ui';

export default function AdminPartnerApplications() {
  const t = useT();
  const w = t.adminApplications;
  const partnerTypes = t.partner.options as Record<string, { label: string }>;
  const [a, setA] = useState<AdminPartnerApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');

  const load = useCallback(async (r = false) => {
    try {
      if (r) setRefreshing(true);
      else setLoading(true);
      setError('');
      setA(await getAdminPartnerApplications());
    } catch (e: any) {
      setError(e?.message || getStrings().adminApplications.loadFailed);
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
      notify(e?.message || getStrings().adminApplications.updateFailed);
    } finally {
      setWorking('');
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

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro eyebrow={w.eyebrow} title={w.introTitle} subtitle={w.introSub} />

      {error ? (
        <Card>
          <ErrorState title={w.loadError} message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label={w.pending} icon="time" tone="warning" value={String(a.filter((x) => x.status === 'pending').length)} />
            <Stat label={w.total} icon="briefcase" tone="info" value={String(a.length)} />
          </View>
          <View style={[adminStyles.list, styles.mt16]}>
            {a.length === 0 ? (
              <SoftEmpty text={w.none} />
            ) : (
              a.map((x) => (
                <Card key={x.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">{x.business_name}</AppText>
                      <AppText variant="caption" tone="muted">
                        {partnerTypes[x.partnership_type]?.label ?? humanize(x.partnership_type)}
                      </AppText>
                    </View>
                    <AdminStatus status={x.status} />
                  </View>
                  <View style={adminStyles.divider} />
                  <Field label={w.contact} value={x.contact_name} />
                  <Field label={w.email} value={x.email} />
                  <Field label={w.phone} value={x.phone} />
                  <Field label={w.area} value={x.city_area || w.notProvided} />
                  {x.message ? (
                    <View style={[adminStyles.box, styles.mt8]}>
                      <AppText variant="caption">{x.message}</AppText>
                    </View>
                  ) : null}
                  <View style={adminStyles.actions}>
                    {x.status !== 'contacted' ? (
                      <Button label={w.contacted} size="sm" variant="secondary" icon="call-outline" disabled={!!working} loading={working === x.id + 'contacted'} onPress={() => change(x.id, 'contacted')} />
                    ) : null}
                    {x.status !== 'approved' ? (
                      <Button label={w.approve} size="sm" icon="checkmark" disabled={!!working} loading={working === x.id + 'approved'} onPress={() => change(x.id, 'approved')} />
                    ) : null}
                    {x.status !== 'rejected' ? (
                      <Button label={w.reject} size="sm" variant="danger" disabled={!!working} loading={working === x.id + 'rejected'} onPress={() => change(x.id, 'rejected')} />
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
