/**
 * Invite links. They point at the web app's /invite page, which works for
 * everyone: in a browser it offers "Open in the app" and "Continue on the
 * web"; inside the app (walkward54://invite?...) it goes straight on.
 *
 * - ?ref=CODE     a referral code (saved, then applied when the person signs up)
 * - ?family=CODE  a family circle code (filled in on the Family circle screen)
 *
 * The https link doesn't open the Android app by itself yet: that needs
 * Android App Links (intent filter + assetlinks.json) in a new app build.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const WEB_ORIGIN = 'https://chalegaindia.vercel.app';

/** The server checks codes; this only keeps links tidy. */
const CODE = /^[A-Za-z0-9_-]{3,32}$/;

/** Cleans a code from a link: letters, digits, - and _, upper case, or null. */
export function cleanInviteCode(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  return CODE.test(code) ? code : null;
}

export function inviteLink(params: { ref?: string | null; family?: string | null }): string {
  const q = new URLSearchParams();
  if (params.ref) q.set('ref', params.ref);
  if (params.family) q.set('family', params.family);
  const query = q.toString();
  return `${WEB_ORIGIN}/invite${query ? `?${query}` : ''}`;
}

/** The same invite inside the installed app. */
export function inviteAppLink(params: { ref?: string | null; family?: string | null }): string {
  return inviteLink(params).replace(`${WEB_ORIGIN}/`, 'walkward54://');
}

/* A family code from an invite opened before signing in, kept until the
 * Family circle screen fills it in. Only the code: joining still needs a tap. */
const PENDING_FAMILY_KEY = 'chalega_pending_family_code';

export async function savePendingFamilyCode(code: string): Promise<void> {
  await AsyncStorage.setItem(PENDING_FAMILY_KEY, code);
}

/** Returns the saved code once, then forgets it. */
export async function takePendingFamilyCode(): Promise<string | null> {
  try {
    const code = cleanInviteCode(await AsyncStorage.getItem(PENDING_FAMILY_KEY));
    await AsyncStorage.removeItem(PENDING_FAMILY_KEY);
    return code;
  } catch {
    return null;
  }
}
