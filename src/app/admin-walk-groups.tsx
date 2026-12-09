import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirmAction, notify, promptText } from '@/components/admin/adminDialogs';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles } from '@/components/admin/AdminParts';
import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { getStrings, useT } from '@/lib/i18n';
import {
  AdminWalkGroup,
  adminListWalkGroups,
  adminSetWalkGroupStatus,
  formatTime,
} from '@/services/communityService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, Stat, space } from '@/ui';

/** Text for messages from handlers, read when they show. */
const aw = () => getStrings().adminWalkGroups;

export default function AdminWalkGroups() {
  const w = useT().adminWalkGroups;
  if (!FEATURES.walkGroups) return <FeatureUnavailable title={w.unavailableTitle} fallbackHref="/admin" />;
  return <AdminWalkGroupsPanel />;
}

function AdminWalkGroupsPanel() {
  const t = useT();
  const w = t.adminWalkGroups;
  const [groups, setGroups] = useState<AdminWalkGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');

  const load = useCallback(async (refresh = false) => {
    try {
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError('');
      setGroups(await adminListWalkGroups(null));
    } catch (e) {
      setError(errorMessage(e, aw().loadFailed));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const change = async (g: AdminWalkGroup, status: 'approved' | 'rejected' | 'archived') => {
    let note = '';
    if (status === 'rejected') {
      const answer = await promptText(aw().rejectPrompt(g.name));
      if (answer === null) return;
      note = answer || 'Please check the details and try again.';
    } else if (!(await confirmAction(status === 'approved' ? aw().approveConfirm(g.name) : aw().archiveConfirm(g.name)))) {
      return;
    }
    try {
      setWorking(g.id + status);
      await adminSetWalkGroupStatus(g.id, status, note);
      await load(true);
    } catch (e) {
      notify(errorMessage(e, aw().updateFailed));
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

  const pending = groups.filter((g) => g.status === 'pending');
  const ordered = [...pending, ...groups.filter((g) => g.status !== 'pending')];

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro
        eyebrow={w.eyebrow}
        title={w.title}
        subtitle={w.introSub}
      />

      {error ? (
        <Card>
          <ErrorState title={w.loadError} message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label={w.toReview} icon="time" tone="warning" value={String(pending.length)} />
            <Stat label={w.live} icon="people" tone="success" value={String(groups.filter((g) => g.status === 'approved').length)} />
          </View>
          <View style={[adminStyles.list, styles.mt16]}>
            {ordered.length === 0 ? (
              <SoftEmpty text={w.none} />
            ) : (
              ordered.map((g) => (
                <Card key={g.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">{g.name}</AppText>
                      <AppText variant="caption" tone="muted">
                        {g.days} · {formatTime(g.start_time)}
                        {g.women_only ? t.walkGroups.womenOnlyTag : ''}
                      </AppText>
                    </View>
                    <AdminStatus status={g.status} />
                  </View>
                  <View style={adminStyles.divider} />
                  <Field label={w.meetingPoint} value={g.meeting_point} />
                  <Field label={w.ward} value={g.ward_id ? String(g.ward_id) : w.notSet} />
                  <Field label={w.startedBy} value={g.creator_name} />
                  <Field label={w.members} value={String(g.member_count)} />
                  {g.description ? (
                    <View style={[adminStyles.box, styles.mt8]}>
                      <AppText variant="caption">{g.description}</AppText>
                    </View>
                  ) : null}
                  <View style={adminStyles.actions}>
                    {g.status !== 'approved' ? (
                      <Button label={w.approve} size="sm" icon="checkmark" disabled={!!working} loading={working === g.id + 'approved'} onPress={() => change(g, 'approved')} />
                    ) : null}
                    {g.status === 'pending' ? (
                      <Button label={w.reject} size="sm" variant="secondary" disabled={!!working} loading={working === g.id + 'rejected'} onPress={() => change(g, 'rejected')} />
                    ) : null}
                    {g.status === 'approved' ? (
                      <Button label={w.archive} size="sm" variant="danger" disabled={!!working} loading={working === g.id + 'archived'} onPress={() => change(g, 'archived')} />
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
