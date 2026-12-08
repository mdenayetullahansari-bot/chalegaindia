import React from 'react';

import { LegalDocument } from '@/components/LegalDocument';
import { termsSections } from '@/lib/legal';
import { useT } from '@/lib/i18n';

export default function TermsScreen() {
  const w = useT().legal;
  return <LegalDocument title={w.termsTitle} subtitle={w.termsSubtitle} sections={termsSections()} />;
}
