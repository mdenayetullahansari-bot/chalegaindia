import React from 'react';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import { Card, EmptyState, Screen, ScreenHeader } from '@/ui';

/**
 * Shown when a screen's feature switch (src/lib/features.ts) is off, so a
 * deep link never reaches database calls that don't exist yet.
 */
export function FeatureUnavailable({
  title,
  fallbackHref = '/more',
}: {
  title: string;
  fallbackHref?: Href;
}) {
  const router = useRouter();

  return (
    <Screen
      edges={['top', 'bottom']}
      header={<ScreenHeader title={title} fallbackHref={fallbackHref} />}
    >
      <Card>
        <EmptyState
          icon="time-outline"
          title="Coming soon"
          message="This part of Chalega isn’t open yet. Check back soon."
          actionLabel="Go back"
          onAction={() => (router.canGoBack() ? router.back() : router.replace(fallbackHref))}
        />
      </Card>
    </Screen>
  );
}
