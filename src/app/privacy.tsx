import React from 'react';

import { LegalDocument } from '@/components/LegalDocument';
import { privacySections, showsTranslation } from '@/lib/legal';
import { useLanguage, useT } from '@/lib/i18n';

export default function PrivacyScreen() {
  const w = useT().legal;
  const language = useLanguage();
  return (
    <LegalDocument
      title={w.privacyTitle}
      subtitle={w.privacySubtitle}
      sections={privacySections(language)}
      translated={showsTranslation(language)}
    />
  );
}
