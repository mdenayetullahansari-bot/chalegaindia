import React from 'react';

import { LegalDocument } from '@/components/LegalDocument';
import { termsSections } from '@/lib/legal';

export default function TermsScreen() {
  return <LegalDocument title="Terms of use" subtitle="The rules for using Chalega Kolkata" sections={termsSections()} />;
}
