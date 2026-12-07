/**
 * /invite?ref=CODE and/or ?family=CODE: the page an invite link opens.
 * See src/lib/invite.ts.
 *
 * - A referral code is saved on this device straight away, and the sign-up
 *   screen applies it when the person makes an account (as /auth?ref= did).
 * - A family code is handed to the Family circle screen, which fills it in.
 *   Joining still needs the person to tap Join there.
 * In a browser the page also offers to open the installed app.
 */
import React, { useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { cleanInviteCode, inviteAppLink, savePendingFamilyCode } from '@/lib/invite';
import { useT } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { captureReferralCode } from '@/services/referralService';
import { AppText, Button, Card, IconBadge, Screen, ScreenHeader, space } from '@/ui';

export default function InviteScreen() {
  const t = useT();
  const w = t.invite;
  const router = useRouter();
  const params = useLocalSearchParams<{ ref?: string; family?: string }>();
  const ref = cleanInviteCode(params.ref);
  const family = cleanInviteCode(params.family);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    supabase.auth
      .getSession()
      .then(({ data }) => Boolean(data.session?.user && !data.session.user.is_anonymous))
      .catch(() => false)
      .then((isIn) => {
        if (!alive) return;
        setSignedIn(isIn);
        // Referral codes are for new accounts only, so save it only when signed out.
        if (!isIn && ref) void captureReferralCode(ref).catch((e) => console.log('Could not save the invite code:', e));
        // Kept so Family circle can fill it in after sign-up.
        if (!isIn && family) void savePendingFamilyCode(family).catch((e) => console.log('Could not save the family code:', e));
      });
    return () => {
      alive = false;
    };
  }, [ref, family]);

  const goOn = () => {
    if (!signedIn) {
      router.replace(ref ? `/auth?ref=${encodeURIComponent(ref)}` : '/auth');
    } else if (family) {
      router.replace(`/family-circle?code=${encodeURIComponent(family)}`);
    } else {
      router.replace('/');
    }
  };

  const onWeb = Platform.OS === 'web';
  const body = family ? w.familyBody(family) : ref ? w.friendBody : w.plainBody;
  const action =
    signedIn === null ? w.checking : !signedIn ? w.signUp : family ? w.openCircle : w.goHome;

  return (
    <Screen edges={['top', 'bottom']} header={<ScreenHeader title={w.title} fallbackHref="/" />}>
      <Card>
        <View style={styles.row}>
          <IconBadge name={family ? 'people' : 'walk'} tone="primary" />
          <View style={styles.flex}>
            <AppText variant="subheading">{family ? w.familyTitle : w.friendTitle}</AppText>
            <AppText tone="muted" style={styles.mt4}>
              {body}
            </AppText>
          </View>
        </View>
        {ref && signedIn === false ? (
          <AppText variant="caption" tone="muted" style={styles.mt12}>
            {w.codeSaved(ref)}
          </AppText>
        ) : null}
        {ref && signedIn ? (
          <AppText variant="caption" tone="muted" style={styles.mt12}>
            {w.alreadyMember}
          </AppText>
        ) : null}
      </Card>

      <Card style={styles.mt12}>
        <AppText variant="bodyStrong">{w.whatTitle}</AppText>
        {[w.what1, w.what2, w.what3].map((line) => (
          <AppText key={line} variant="caption" tone="muted" style={styles.mt4}>
            • {line}
          </AppText>
        ))}
      </Card>

      {onWeb ? (
        <Button
          label={w.openApp}
          icon="open-outline"
          fullWidth
          onPress={() => Linking.openURL(inviteAppLink({ ref, family })).catch(() => undefined)}
          style={styles.mt16}
        />
      ) : null}
      <Button
        label={onWeb ? w.continueWeb(action) : action}
        variant={onWeb ? 'secondary' : 'primary'}
        fullWidth
        disabled={signedIn === null}
        onPress={goOn}
        style={onWeb ? styles.mt8 : styles.mt16}
      />
      {onWeb ? (
        <AppText variant="caption" tone="muted" align="center" style={styles.mt8}>
          {w.appNote}
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
});
