/**
 * Share a picture card to Instagram Stories, Facebook Stories or Snapchat,
 * with the person's invite link.
 *
 * Nothing is ever posted for the person: each target opens that app's own
 * editor (or the share sheet), and the person decides whether to post.
 *
 * How each target works (Android):
 * - Instagram Stories: the `com.instagram.share.ADD_TO_STORY` intent, with the
 *   Meta app ID as `source_application` (required by Meta since January 2023).
 * - Facebook Stories: the `com.facebook.stories.ADD_TO_STORY` intent, with the
 *   same Meta app ID.
 * - Snapchat: the card image is handed to Snapchat with a plain share intent.
 *   Creative Kit (which can attach a link) needs a Snap Kit client ID and
 *   Snap's approval, so it isn't used yet.
 *
 * Story apps don't reliably take a link from another app, so the invite link
 * is also copied to the clipboard: the person pastes it into a Link sticker.
 *
 * The native pieces (react-native-share, react-native-view-shot,
 * expo-clipboard) arrive with a new app build. Until then, and when an app
 * isn't installed or the Meta app ID isn't set, this falls back to the
 * system share sheet, so the buttons always do something useful.
 *
 * Only step counts go on a card: never health data.
 */
import type { RefObject } from 'react';
import { Platform, Share as RNShare, TurboModuleRegistry, type View } from 'react-native';
import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo';
import type { Social } from 'react-native-share';

export type StoryTarget = 'instagram' | 'facebook' | 'snapchat';

/** Card size in the layout (dp); the image is saved at 3x (1080 x 1920, the Stories size). */
export const STORY_CARD = { width: 360, height: 640 } as const;
const STORY_PIXELS = { width: 1080, height: 1920 } as const;

/** The card's background, also used for the area around it in Stories. */
export const STORY_TOP_COLOR = '#061B2E';
export const STORY_BOTTOM_COLOR = '#0E2A44';

const PACKAGES: Record<StoryTarget, string> = {
  instagram: 'com.instagram.android',
  facebook: 'com.facebook.katana',
  snapchat: 'com.snapchat.android',
};

/**
 * The Meta (Facebook) app ID, from app.json `expo.extra.share.metaAppId`.
 * It is a public identifier, not a secret (it travels in every share intent).
 * Empty until the owner registers an app at developers.facebook.com.
 */
export function metaAppId(): string | null {
  const extra = Constants.expoConfig?.extra as { share?: { metaAppId?: unknown } } | undefined;
  const id = extra?.share?.metaAppId;
  return typeof id === 'string' && /^\d{5,20}$/.test(id) ? id : null;
}

/* Lazy native modules ------------------------------------------------------ */

type ShareModule = typeof import('react-native-share').default;
type ViewShotModule = typeof import('react-native-view-shot');
type ClipboardModule = typeof import('expo-clipboard');

let shareCache: ShareModule | null | undefined;
let viewShotCache: ViewShotModule | null | undefined;
let clipboardCache: ClipboardModule | null | undefined;

/* Each library looks up its native module as soon as it is imported and
 * throws when the module isn't in the build, so check first, then require. */

function loadShare(): ShareModule | null {
  if (shareCache !== undefined) return shareCache;
  shareCache = null;
  if (Platform.OS === 'web') return shareCache;
  try {
    if (TurboModuleRegistry.get('RNShare')) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy load: the native module may be missing
      shareCache = (require('react-native-share') as typeof import('react-native-share')).default;
    }
  } catch (e) {
    console.log('Story sharing unavailable:', e);
    shareCache = null;
  }
  return shareCache;
}

function loadViewShot(): ViewShotModule | null {
  if (viewShotCache !== undefined) return viewShotCache;
  viewShotCache = null;
  if (Platform.OS === 'web') return viewShotCache;
  try {
    if (TurboModuleRegistry.get('RNViewShot')) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy load: the native module may be missing
      viewShotCache = require('react-native-view-shot') as ViewShotModule;
    }
  } catch (e) {
    console.log('Card pictures unavailable:', e);
    viewShotCache = null;
  }
  return viewShotCache;
}

function loadClipboard(): ClipboardModule | null {
  if (clipboardCache !== undefined) return clipboardCache;
  clipboardCache = null;
  try {
    if (requireOptionalNativeModule('ExpoClipboard')) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy load: the native module may be missing
      clipboardCache = require('expo-clipboard') as ClipboardModule;
    }
  } catch (e) {
    console.log('Clipboard unavailable:', e);
    clipboardCache = null;
  }
  return clipboardCache;
}

/** True when this build can make a picture of a card (so the hidden card is worth rendering). */
export const cardPicturesAvailable = () => loadViewShot() !== null;

/* Sharing -------------------------------------------------------------------- */

export type StoryShareInput = {
  target: StoryTarget;
  /** The hidden card to photograph. */
  cardRef: RefObject<View | null>;
  /** The invite link: copied for the Link sticker, and in the fallback text. */
  link: string;
  /** Text for the share sheet fallback (already includes the link). */
  fallbackText: string;
};

/**
 * - `story`: the app's story editor opened; the link was copied when `linkCopied`.
 * - `sheet`: the system share sheet opened instead.
 * - `failed`: nothing could be opened.
 */
export type StoryShareResult = { via: 'story' | 'sheet' | 'failed'; linkCopied: boolean };

async function captureCard(cardRef: RefObject<View | null>): Promise<string | null> {
  const shot = loadViewShot();
  if (!shot || !cardRef.current) return null;
  try {
    return await shot.captureRef(cardRef, {
      format: 'png',
      result: 'tmpfile',
      width: STORY_PIXELS.width,
      height: STORY_PIXELS.height,
      fileName: 'chalega-card',
    });
  } catch (e) {
    console.log('Could not make the card picture:', e);
    return null;
  }
}

async function isInstalled(share: ShareModule, target: StoryTarget): Promise<boolean> {
  // isPackageInstalled is Android only (it rejects on iOS).
  if (Platform.OS !== 'android') return false;
  try {
    const r = await share.isPackageInstalled(PACKAGES[target]);
    return r.isInstalled === true;
  } catch {
    return false;
  }
}

async function copyLink(link: string): Promise<boolean> {
  const clip = loadClipboard();
  if (!clip) return false;
  try {
    await clip.setStringAsync(link);
    return true;
  } catch {
    return false;
  }
}

const asFileUrl = (uri: string) => (uri.startsWith('file://') ? uri : `file://${uri}`);

/** The system share sheet: the picture when there is one, otherwise text. */
async function shareSheet(share: ShareModule | null, image: string | null, text: string): Promise<boolean> {
  if (share && image) {
    try {
      await share.open({ url: asFileUrl(image), type: 'image/png', message: text, failOnCancel: false });
      return true;
    } catch (e) {
      console.log('Picture share sheet failed, sending text:', e);
    }
  }
  try {
    await RNShare.share({ message: text });
    return true;
  } catch (e) {
    console.log('Share sheet failed:', e);
    return false;
  }
}

export async function shareToStory(input: StoryShareInput): Promise<StoryShareResult> {
  const { target, cardRef, link, fallbackText } = input;
  const share = loadShare();
  const image = await captureCard(cardRef);
  const appId = metaAppId();
  const needsAppId = target === 'instagram' || target === 'facebook';

  const canOpenApp =
    share !== null && image !== null && (!needsAppId || appId !== null) && (await isInstalled(share, target));

  if (share && image && canOpenApp) {
    const linkCopied = await copyLink(link);
    const file = asFileUrl(image);
    try {
      if (target === 'instagram') {
        await share.shareSingle({
          social: share.Social.INSTAGRAM_STORIES as Social.InstagramStories,
          appId: appId as string,
          backgroundImage: file,
          backgroundTopColor: STORY_TOP_COLOR,
          backgroundBottomColor: STORY_BOTTOM_COLOR,
          // Instagram may ignore these; the copied link is the dependable path.
          linkUrl: link,
          type: 'image/png',
        });
      } else if (target === 'facebook') {
        await share.shareSingle({
          social: share.Social.FACEBOOK_STORIES as Social.FacebookStories,
          appId: appId as string,
          backgroundImage: file,
          backgroundTopColor: STORY_TOP_COLOR,
          backgroundBottomColor: STORY_BOTTOM_COLOR,
          type: 'image/png',
        });
      } else {
        await share.shareSingle({
          social: share.Social.SNAPCHAT as Social.Snapchat,
          url: file,
          type: 'image/png',
          message: fallbackText,
        });
      }
      return { via: 'story', linkCopied };
    } catch (e) {
      console.log(`Opening ${target} failed, using the share sheet:`, e);
    }
  }

  const ok = await shareSheet(share, image, fallbackText);
  return { via: ok ? 'sheet' : 'failed', linkCopied: false };
}
