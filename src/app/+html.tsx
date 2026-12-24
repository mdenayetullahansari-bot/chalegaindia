/**
 * The website's HTML shell (static export). Default search and share tags,
 * the brand colour, and structured data (JSON-LD) that tells search engines
 * Chalega Kolkata is an organisation with an app. Per-page titles come from
 * SeoHead in the root layout.
 */
import type { PropsWithChildren } from 'react';
import { ScrollViewStyleReset } from 'expo-router/html';

import { SITE, absoluteUrl, socialLinks } from '@/lib/site';

const jsonLd = () => {
  const sameAs = socialLinks().map((s) => s.url);
  return JSON.stringify([
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: SITE.name,
      url: SITE.url,
      logo: absoluteUrl('/logo-512.png'),
      areaServed: { '@type': 'City', name: 'Kolkata' },
      ...(sameAs.length ? { sameAs } : {}),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE.name,
      url: SITE.url,
      inLanguage: ['en-IN', 'bn-IN', 'hi-IN', 'ur-IN'],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'MobileApplication',
      name: SITE.name,
      operatingSystem: 'Android',
      applicationCategory: 'HealthApplication',
      description: SITE.description,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
      ...(SITE.playStoreUrl ? { downloadUrl: SITE.playStoreUrl } : {}),
    },
  ]);
};

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en-IN">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <meta name="theme-color" content="#C2452D" />
        <meta name="keywords" content={SITE.keywords} />
        <meta name="application-name" content={SITE.name} />
        <meta name="apple-mobile-web-app-title" content={SITE.name} />
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/logo-512.png" />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd() }} />
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: 'body{background-color:#F6F4EF;}' }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
