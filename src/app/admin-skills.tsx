import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { confirmAction, notify, promptText } from '@/components/admin/adminDialogs';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles } from '@/components/admin/AdminParts';
import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import {
  AdminSkillProvider,
  AdminSkillReport,
  SkillProviderStatus,
  adminListSkillProviders,
  adminListSkillReports,
  adminResolveSkillReport,
  adminSetSkillProviderStatus,
  errorMessage,
  formatPrice,
} from '@/services/skillsService';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  LoadingState,
  Screen,
  ScreenHeader,
  SectionHeader,
  Stat,
  colors,
  radius,
  space,
} from '@/ui';

type Filter = 'pending' | 'approved' | 'all';

export default function AdminSkills() {
  if (!FEATURES.wardSkills) return <FeatureUnavailable title="Ward Skills admin" fallbackHref="/admin" />;
  return <AdminSkillsPanel />;
}

function AdminSkillsPanel() {
  const [providers, setProviders] = useState<AdminSkillProvider[]>([]);
  const [reports, setReports] = useState<AdminSkillReport[]>([]);
  const [filter, setFilter] = useState<Filter>('pending');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');

  const load = useCallback(
    async (refresh = false) => {
      try {
        refresh ? setRefreshing(true) : setLoading(true);
        setError('');
        const [p, r] = await Promise.all([
          adminListSkillProviders(filter === 'all' ? null : filter),
          adminListSkillReports(false),
        ]);
        setProviders(p);
        setReports(r);
      } catch (e) {
        setError(errorMessage(e, 'Could not load Ward Skills.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [filter],
  );

  useEffect(() => {
    load();
  }, [load]);

  const setStatus = async (p: AdminSkillProvider, status: SkillProviderStatus) => {
    let note = '';
    if (status === 'rejected' || status === 'suspended') {
      const answer = await promptText(
        status === 'rejected'
          ? `What should ${p.display_name} change? (shown to them)`
          : `Why is ${p.display_name} being suspended? (shown to them)`,
      );
      if (answer === null) return;
      note = answer || (status === 'rejected' ? 'Please check your details and try again.' : 'Suspended after review.');
    } else if (!(await confirmAction(`Set ${p.display_name} to ${status}?`))) {
      return;
    }

    try {
      setWorking(p.id + status);
      await adminSetSkillProviderStatus(p.id, status, note);
      await load(true);
    } catch (e) {
      notify(errorMessage(e, 'Could not update the provider.'));
    } finally {
      setWorking('');
    }
  };

  const resolve = async (r: AdminSkillReport) => {
    if (!(await confirmAction('Mark this report as resolved?'))) return;
    try {
      setWorking(r.id);
      await adminResolveSkillReport(r.id);
      await load(true);
    } catch (e) {
      notify(errorMessage(e, 'Could not resolve the report.'));
    } finally {
      setWorking('');
    }
  };

  const header = <ScreenHeader title="Ward Skills" subtitle="Admin" fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading Ward Skills…" />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro
        eyebrow="Marketplace"
        title="Skill providers"
        subtitle="Check identity and details before approving. Home-visit skills need extra care."
      />

      {error ? (
        <Card>
          <ErrorState title="Couldn’t load Ward Skills" message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label="Open reports" icon="flag" tone={reports.length ? 'danger' : 'neutral'} value={String(reports.length)} />
            <Stat label={filter === 'all' ? 'Providers' : `Shown (${filter})`} icon="people" tone="info" value={String(providers.length)} />
          </View>

          <View style={[styles.segment, styles.mt16]}>
            {(['pending', 'approved', 'all'] as Filter[]).map((f) => (
              <Pressable
                key={f}
                onPress={() => setFilter(f)}
                accessibilityRole="tab"
                accessibilityState={{ selected: filter === f }}
                style={[styles.segmentItem, filter === f && styles.segmentActive]}
              >
                <AppText variant="bodyStrong" tone={filter === f ? 'default' : 'muted'}>
                  {f === 'pending' ? 'To review' : f === 'approved' ? 'Live' : 'All'}
                </AppText>
              </Pressable>
            ))}
          </View>

          <View style={[adminStyles.list, styles.mt16]}>
            {providers.length === 0 ? (
              <SoftEmpty text={filter === 'pending' ? 'Nothing waiting for review.' : 'No providers.'} />
            ) : (
              providers.map((p) => (
                <Card key={p.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">{p.display_name}</AppText>
                      <AppText variant="caption" tone="muted">
                        {p.category_id} · {formatPrice(p)}
                      </AppText>
                    </View>
                    <AdminStatus status={p.status} />
                  </View>
                  <View style={adminStyles.divider} />
                  <Field label="Phone" value={p.phone} />
                  <Field label="Ward" value={p.ward_id ? String(p.ward_id) : 'Not set'} />
                  <Field label="Area" value={p.area || 'Not set'} />
                  <Field label="Available" value={p.availability || 'Not set'} />
                  <Field label="Jobs / rating" value={`${p.jobs_done} jobs · ${p.rating_count ? `${p.rating_avg.toFixed(1)}★ (${p.rating_count})` : 'no ratings'}`} />
                  {p.open_reports > 0 ? <Field label="Open reports" value={String(p.open_reports)} /> : null}
                  {p.bio ? (
                    <View style={[adminStyles.box, styles.mt8]}>
                      <AppText variant="caption">{p.bio}</AppText>
                    </View>
                  ) : null}
                  {p.admin_note ? (
                    <AppText variant="caption" tone="muted" style={styles.mt8}>
                      Note: {p.admin_note}
                    </AppText>
                  ) : null}
                  <View style={adminStyles.actions}>
                    {p.status !== 'approved' ? (
                      <Button label="Approve" size="sm" icon="checkmark" disabled={!!working} loading={working === p.id + 'approved'} onPress={() => setStatus(p, 'approved')} />
                    ) : null}
                    {p.status === 'pending' ? (
                      <Button label="Reject" size="sm" variant="secondary" disabled={!!working} loading={working === p.id + 'rejected'} onPress={() => setStatus(p, 'rejected')} />
                    ) : null}
                    {p.status !== 'suspended' ? (
                      <Button label="Suspend" size="sm" variant="danger" disabled={!!working} loading={working === p.id + 'suspended'} onPress={() => setStatus(p, 'suspended')} />
                    ) : null}
                  </View>
                </Card>
              ))
            )}
          </View>

          <SectionHeader title="Open reports" />
          <View style={adminStyles.list}>
            {reports.length === 0 ? (
              <SoftEmpty text="No open reports." />
            ) : (
              reports.map((r) => (
                <Card key={r.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">{r.provider_name}</AppText>
                      <AppText variant="caption" tone="muted">
                        {new Date(r.created_at).toLocaleString('en-IN')}
                      </AppText>
                    </View>
                    <AdminStatus status={r.status} />
                  </View>
                  <View style={[adminStyles.box, styles.mt8]}>
                    <AppText variant="caption">{r.reason}</AppText>
                  </View>
                  <View style={adminStyles.actions}>
                    <Button label="Mark resolved" size="sm" variant="secondary" icon="checkmark" disabled={!!working} loading={working === r.id} onPress={() => resolve(r)} />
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
  segment: { flexDirection: 'row', padding: space.xs, borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
  segmentItem: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: radius.sm },
  segmentActive: { backgroundColor: colors.surface },
});
