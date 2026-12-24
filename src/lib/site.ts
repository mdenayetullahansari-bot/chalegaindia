/**
 * Website facts in one place: the address Google shows, social accounts and
 * the Play Store link. Fill in a link when the account exists; empty ones are
 * hidden everywhere (About page, Me, search engines).
 *
 * When you buy a domain (e.g. chalegakolkata.in), change `url` here and in
 * public/robots.txt and public/sitemap.xml.
 */
export const SITE = {
  url: 'https://chalegaindia.vercel.app',
  name: 'Chalega Kolkata',
  tagline: 'Walk together, ward by ward',
  description:
    'Chalega Kolkata is a free walking and community app for Kolkata families. Count your steps, walk with your ward and family, join maidan challenges, swap with neighbours on Para Bodol and look after your health, in English, Bengali, Hindi and Urdu.',
  keywords:
    'Kolkata walking app, step counter Kolkata, KMC ward, Kolkata health app, family fitness, maidan walk, Para Bodol, walking challenge India, Bengali health app, Urdu health app',
  /** Paste the full link when each account is created. */
  social: {
    instagram: '',
    facebook: '',
    youtube: '',
    x: '',
    whatsapp: '',
    linkedin: '',
  },
  /** Play Store link once the app is published; empty shows "coming soon". */
  playStoreUrl: '',
  ogImage: '/og-image.png',
} as const;

export type SocialKey = keyof typeof SITE.social;

export const SOCIAL_LABELS: Record<SocialKey, { label: string; icon: string }> = {
  instagram: { label: 'Instagram', icon: 'logo-instagram' },
  facebook: { label: 'Facebook', icon: 'logo-facebook' },
  youtube: { label: 'YouTube', icon: 'logo-youtube' },
  x: { label: 'X', icon: 'logo-twitter' },
  whatsapp: { label: 'WhatsApp channel', icon: 'logo-whatsapp' },
  linkedin: { label: 'LinkedIn', icon: 'logo-linkedin' },
};

/** Social accounts that have a link, in display order. */
export function socialLinks(): { key: SocialKey; url: string; label: string; icon: string }[] {
  return (Object.keys(SITE.social) as SocialKey[])
    .filter((k) => SITE.social[k].trim() !== '')
    .map((k) => ({ key: k, url: SITE.social[k], ...SOCIAL_LABELS[k] }));
}

/** Pages anyone can open without signing in. These are the ones search engines index. */
export const PUBLIC_PAGES: { path: string; title: string; description: string }[] = [
  {
    path: '/about',
    title: 'Chalega Kolkata: the walking app for Kolkata families',
    description: SITE.description,
  },
  {
    path: '/auth',
    title: 'Join Chalega Kolkata, free',
    description: 'Create a free Chalega Kolkata account. Walk with your family and your KMC ward, earn points and look after your health.',
  },
  {
    path: '/invite',
    title: 'You are invited to Chalega Kolkata',
    description: 'A friend or family member invited you to walk with them on Chalega Kolkata.',
  },
  {
    path: '/privacy',
    title: 'Privacy policy · Chalega Kolkata',
    description: 'What Chalega Kolkata collects, why, and how you control your health and step data.',
  },
  {
    path: '/terms',
    title: 'Terms of use · Chalega Kolkata',
    description: 'The rules for using Chalega Kolkata.',
  },
];

export const absoluteUrl = (path: string) => `${SITE.url}${path === '/' ? '' : path}`;
