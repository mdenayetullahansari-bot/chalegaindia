/**
 * "Share my week" text for WhatsApp and other chat apps: a little bar chart
 * made of block characters, the week's numbers, and an invite link.
 * Text only, so it needs no image library or new app build.
 */
import { inviteLink } from '@/lib/invite';
import { getMyReferralCode } from '@/services/referralService';

const BLOCKS = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];

/** One block per day, oldest first, scaled to the best day. */
export function weekBars(steps: number[]): string {
  const max = Math.max(1, ...steps);
  return steps
    .map((s) => (s <= 0 ? BLOCKS[0] : BLOCKS[Math.max(1, Math.round((s / max) * (BLOCKS.length - 1)))]))
    .join('');
}

/** The person's invite link, or the plain invite page when the code can't be loaded. */
export async function myInviteLink(): Promise<string> {
  try {
    return inviteLink({ ref: await getMyReferralCode() });
  } catch (e) {
    console.log('Referral code unavailable for sharing:', e);
    return inviteLink({});
  }
}
