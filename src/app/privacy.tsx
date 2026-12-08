import React from 'react';

import { LegalDocument } from '@/components/LegalDocument';
import { privacySections } from '@/lib/legal';
import { useT } from '@/lib/i18n';

export default function PrivacyScreen() {
  const w = useT().legal;
  return <LegalDocument title={w.privacyTitle} subtitle={w.privacySubtitle} sections={privacySections()} />;
}
