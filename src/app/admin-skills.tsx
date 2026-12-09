import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { confirmAction, notify, promptText } from '@/components/admin/adminDialogs';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles } from '@/components/admin/AdminParts';
import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { getStrings, useT } from '@/lib/i18n';
import {
  AdminSkillProvider,
  AdminSkillReport,
  SkillProviderStatus,
  adminListSkillProviders,
  adminListSkillReports,
  adminResolveSkillReport,
  adminSetSkillProviderStatus,
  errorMessage,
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

/** Text for messages from handlers, read when they show. */
const skl = () => getStrings().adminSkills;

export default function AdminSkills() {
  const t = useT();
  if (!FEATURES.wardSkills) return <FeatureUnavailable title={t.adminSkills.unavailableTitle} fallbackHref="/admin" />;
  return <AdminSkillsPanel />;
}

function AdminSkillsPanel() {
  const t = useT();
  const w = t.adminSkills;
  const filterName = (f: Filter) => (f === 'pending' ? w.toReview : f === 'approved' ? w.live : w.all);
  const price = (p: AdminSkillProvider) =>
    p.price_from == null ? t.skills.priceOnRequest : t.skills.priceFrom(p.price_from.toLocaleString('en-IN'), p.price_unit);
  const when = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return t.pointsActivity.when(d.getDate(), t.dates.monthsShort[d.getMonth()], d.getFullYear(), t.dates.time(d.getHours(), d.getMinutes()));
  };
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
        if (refresh) setRefreshing(true);
        else setLoading(true);
        setError('');
        const [p, r] = await Promise.all([
          adminListSkillProviders(filter === 'all' ? null : filter),
          adminListSkillReports(false),
        ]);
        setProviders(p);
        setReports(r);
      } catch (e) {
        setError(errorMessage(e, skl().loadFailed));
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
        status === 'rejected' ? skl().rejectPrompt(p.display_name) : skl().suspendPrompt(p.display_name),
      );
      if (answer === null) return;
      note = answer || (status === 'rejected' ? 'Please check your details and try again.' : 'Suspended after review.');
    } else if (!(await confirmAction(skl().setConfirm(p.display_name, getStrings().adminShared.status[status] ?? status)))) {
      return;
    }

    try {
      setWorking(p.id + status);
      await adminSetSkillProviderStatus(p.id, status, note);
      await load(true);
    } catch (e) {
      notify(errorMessage(e, skl().updateFailed));
    } finally {
      setWorking('');
    }
  };

  const resolve = async (r: AdminSkillReport) => {
    if (!(await confirmAction(skl().resolveConfirm))) return;
    try {
      setWorking(r.id);
      await adminResolveSkillReport(r.id);
      await load(true);
    } catch (e) {
      notify(errorMessage(e, skl().resolveFailed));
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
      <AdminIntro
        eyebrow={w.eyebrow}
        title={w.introTitle}
        subtitle={w.introSub}
      />

      {error ? (
        <Card>
          <ErrorState title={w.loadError} message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label={w.openReports} icon="flag" tone={reports.length ? 'danger' : 'neutral'} value={String(reports.length)} />
            <Stat label={filter === 'all' ? w.providers : w.shown(filterName(filter))} icon="people" tone="info" value={String(providers.length)} />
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
                  {filterName(f)}
                </AppText>
              </Pressable>
            ))}
          </View>

          <View style={[adminStyles.list, styles.mt16]}>
            {providers.length === 0 ? (
              <SoftEmpty text={filter === 'pending' ? w.noneWaiting : w.noProviders} />
            ) : (
              providers.map((p) => (
                <Card key={p.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">{p.display_name}</AppText>
                      <AppText variant="caption" tone="muted">
                        {p.category_id} · {price(p)}
                      </AppText>
                    </View>
                    <AdminStatus status={p.status} />
                  </View>
                  <View style={adminStyles.divider} />
                  <Field label={w.phone} value={p.phone} />
                  <Field label={w.ward} value={p.ward_id ? String(p.ward_id) : w.notSet} />
                  <Field label={w.area} value={p.area || w.notSet} />
                  <Field label={w.available} value={p.availability || w.notSet} />
                  <Field label={w.jobsRating} value={w.jobsLine(p.jobs_done, p.rating_count ? `${p.rating_avg.toFixed(1)}★ (${p.rating_count})` : w.noRatings)} />
                  {p.open_reports > 0 ? <Field label={w.openReports} value={String(p.open_reports)} /> : null}
                  {p.bio ? (
                    <View style={[adminStyles.box, styles.mt8]}>
                      <AppText variant="caption">{p.bio}</AppText>
                    </View>
                  ) : null}
                  {p.admin_note ? (
                    <AppText variant="caption" tone="muted" style={styles.mt8}>
                      {w.note(p.admin_note)}
                    </AppText>
                  ) : null}
                  <View style={adminStyles.actions}>
                    {p.status !== 'approved' ? (
                      <Button label={w.approve} size="sm" icon="checkmark" disabled={!!working} loading={working === p.id + 'approved'} onPress={() => setStatus(p, 'approved')} />
                    ) : null}
                    {p.status === 'pending' ? (
                      <Button label={w.reject} size="sm" variant="secondary" disabled={!!working} loading={working === p.id + 'rejected'} onPress={() => setStatus(p, 'rejected')} />
                    ) : null}
                    {p.status !== 'suspended' ? (
                      <Button label={w.suspend} size="sm" variant="danger" disabled={!!working} loading={working === p.id + 'suspended'} onPress={() => setStatus(p, 'suspended')} />
                    ) : null}
                  </View>
                </Card>
              ))
            )}
          </View>

          <SectionHeader title={w.openReports} />
          <View style={adminStyles.list}>
            {reports.length === 0 ? (
              <SoftEmpty text={w.noReports} />
            ) : (
              reports.map((r) => (
                <Card key={r.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">{r.provider_name}</AppText>
                      <AppText variant="caption" tone="muted">
                        {when(r.created_at)}
                      </AppText>
                    </View>
                    <AdminStatus status={r.status} />
                  </View>
                  <View style={[adminStyles.box, styles.mt8]}>
                    <AppText variant="caption">{r.reason}</AppText>
                  </View>
                  <View style={adminStyles.actions}>
                    <Button label={w.markResolved} size="sm" variant="secondary" icon="checkmark" disabled={!!working} loading={working === r.id} onPress={() => resolve(r)} />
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
