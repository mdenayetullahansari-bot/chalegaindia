import React from 'react';

import { LegalDocument } from '@/components/LegalDocument';
import { privacySections } from '@/lib/legal';

export default function PrivacyScreen() {
  return <LegalDocument title="Privacy policy" subtitle="What we collect and why" sections={privacySections()} />;
}
