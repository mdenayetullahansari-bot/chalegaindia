import React from 'react';

import { LegalDocument } from '@/components/LegalDocument';
import { termsSections, showsTranslation } from '@/lib/legal';
import { useLanguage, useT } from '@/lib/i18n';

export default function TermsScreen() {
  const w = useT().legal;
  const language = useLanguage();
  return (
    <LegalDocument
      title={w.termsTitle}
      subtitle={w.termsSubtitle}
      sections={termsSections(language)}
      translated={showsTranslation(language)}
    />
  );
}
