import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirmAction, notify, promptText } from '@/components/admin/adminDialogs';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles } from '@/components/admin/AdminParts';
import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import {
  AdminWalkGroup,
  adminListWalkGroups,
  adminSetWalkGroupStatus,
  formatTime,
} from '@/services/communityService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, Stat, space } from '@/ui';

export default function AdminWalkGroups() {
  if (!FEATURES.walkGroups) return <FeatureUnavailable title="Walk groups admin" fallbackHref="/admin" />;
  return <AdminWalkGroupsPanel />;
}

function AdminWalkGroupsPanel() {
  const [groups, setGroups] = useState<AdminWalkGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');

  const load = useCallback(async (refresh = false) => {
    try {
      refresh ? setRefreshing(true) : setLoading(true);
      setError('');
      setGroups(await adminListWalkGroups(null));
    } catch (e) {
      setError(errorMessage(e, 'Could not load walk groups.'));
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
      const answer = await promptText(`Why is “${g.name}” not approved? (shown to the creator)`);
      if (answer === null) return;
      note = answer || 'Please check the details and try again.';
    } else if (!(await confirmAction(`${status === 'approved' ? 'Approve' : 'Archive'} “${g.name}”?`))) {
      return;
    }
    try {
      setWorking(g.id + status);
      await adminSetWalkGroupStatus(g.id, status, note);
      await load(true);
    } catch (e) {
      notify(errorMessage(e, 'Could not update the group.'));
    } finally {
      setWorking('');
    }
  };

  const header = <ScreenHeader title="Walk groups" subtitle="Admin" fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading walk groups…" />
      </Screen>
    );
  }

  const pending = groups.filter((g) => g.status === 'pending');
  const ordered = [...pending, ...groups.filter((g) => g.status !== 'pending')];

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro
        eyebrow="Community"
        title="Walk groups"
        subtitle="Approve groups that meet in public places with clear, safe details."
      />

      {error ? (
        <Card>
          <ErrorState title="Couldn’t load walk groups" message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label="To review" icon="time" tone="warning" value={String(pending.length)} />
            <Stat label="Live" icon="people" tone="success" value={String(groups.filter((g) => g.status === 'approved').length)} />
          </View>
          <View style={[adminStyles.list, styles.mt16]}>
            {ordered.length === 0 ? (
              <SoftEmpty text="No walk groups yet." />
            ) : (
              ordered.map((g) => (
                <Card key={g.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">{g.name}</AppText>
                      <AppText variant="caption" tone="muted">
                        {g.days} · {formatTime(g.start_time)}
                        {g.women_only ? ' · Women only' : ''}
                      </AppText>
                    </View>
                    <AdminStatus status={g.status} />
                  </View>
                  <View style={adminStyles.divider} />
                  <Field label="Meeting point" value={g.meeting_point} />
                  <Field label="Ward" value={g.ward_id ? String(g.ward_id) : 'Not set'} />
                  <Field label="Started by" value={g.creator_name} />
                  <Field label="Members" value={String(g.member_count)} />
                  {g.description ? (
                    <View style={[adminStyles.box, styles.mt8]}>
                      <AppText variant="caption">{g.description}</AppText>
                    </View>
                  ) : null}
                  <View style={adminStyles.actions}>
                    {g.status !== 'approved' ? (
                      <Button label="Approve" size="sm" icon="checkmark" disabled={!!working} loading={working === g.id + 'approved'} onPress={() => change(g, 'approved')} />
                    ) : null}
                    {g.status === 'pending' ? (
                      <Button label="Reject" size="sm" variant="secondary" disabled={!!working} loading={working === g.id + 'rejected'} onPress={() => change(g, 'rejected')} />
                    ) : null}
                    {g.status === 'approved' ? (
                      <Button label="Archive" size="sm" variant="danger" disabled={!!working} loading={working === g.id + 'archived'} onPress={() => change(g, 'archived')} />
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
