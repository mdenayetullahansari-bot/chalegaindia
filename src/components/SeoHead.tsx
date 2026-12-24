/**
 * Search and share tags for the website. Rendered by the root layout so they
 * are in the static HTML of every page (screens behind sign-in render after
 * the session loads, too late for crawlers). Public pages get their own title
 * and description; every other page is marked noindex.
 */
import React from 'react';
import Head from 'expo-router/head';
import { usePathname } from 'expo-router';

import { PUBLIC_PAGES, SITE, absoluteUrl } from '@/lib/site';

export function SeoHead() {
  const path = usePathname() || '/';
  const page = PUBLIC_PAGES.find((p) => p.path === path);
  const title = page?.title ?? SITE.name;
  const description = page?.description ?? SITE.description;
  const url = absoluteUrl(page ? path : '/about');
  const image = absoluteUrl(SITE.ogImage);

  return (
    <Head>
      <title>{title}</title>
      <meta name="description" content={description} />
      <meta name="robots" content={page ? 'index, follow' : 'noindex, follow'} />
      <link rel="canonical" href={url} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content={SITE.name} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={image} />
      <meta property="og:locale" content="en_IN" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={image} />
    </Head>
  );
}
