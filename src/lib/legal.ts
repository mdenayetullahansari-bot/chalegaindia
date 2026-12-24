/**
 * Privacy policy and terms of use (Milestone 8).
 *
 * One source for the in-app screens (/privacy, /terms) and the website
 * (the static web export serves the same routes at
 * https://chalegaindia.vercel.app/privacy and /terms, the URLs the app stores
 * ask for).
 *
 * Keep this in step with what the app really does. When a feature starts
 * collecting something new, or a new company receives data, update the policy
 * and LAST_UPDATED in the same change.
 */

import { privacySectionsBn, privacySectionsHi, termsSectionsBn, termsSectionsHi } from './legalTranslations';

/**
 * Who runs the app and how to reach them. Both must be filled in before a
 * store release: the stores and India's DPDP Act require a contact for
 * privacy requests and complaints.
 */
export const LEGAL_CONTACT = {
  /** The person or business that runs Chalega Kolkata. */
  operator: 'Enayet Ansari',
  /** Email for privacy questions, deletion requests and complaints. */
  email: 'chalegakolkata@gmail.com',
  /** WhatsApp support number with country code, digits only (empty hides it). */
  whatsapp: '919836448469',
  /**
   * Grievance Officer under India's IT Rules, 2021: the person who answers
   * complaints about content people post in the app (walk groups, bazaar
   * prices, skills, events). Name and contact must be published before a
   * store release; a lawyer should confirm the duties.
   */
  grievanceOfficer: {
    name: 'Enayet Ansari',
    /** Empty uses the contact email above. */
    email: 'mdenayetullahansari@gmail.com',
    /** Optional, with country code. */
    phone: '',
  },
};

export const LAST_UPDATED = '11 December 2026';

/**
 * Bengali and Hindi versions (src/lib/legalTranslations.ts) are shown only
 * once a lawyer has checked them against the English. Until then every
 * language shows the English text with a note that it applies.
 */
export const LEGAL_TRANSLATIONS_APPROVED = false;

export type LegalLanguage = 'en' | 'bn' | 'hi' | 'ur';

/** Whether this language shows a translation (true) or the English text (false). */
/** Urdu has no checked translation yet, so it shows the English text with a note in Urdu. */
export const showsTranslation = (language: LegalLanguage) =>
  language !== 'en' && language !== 'ur' && LEGAL_TRANSLATIONS_APPROVED;

export const PRIVACY_URL = 'https://chalegaindia.vercel.app/privacy';
export const TERMS_URL = 'https://chalegaindia.vercel.app/terms';

export type LegalSection = {
  title: string;
  /** Paragraphs. A paragraph that starts with "• " is shown as a bullet. */
  body: string[];
};

const grievance = () => ({
  name: LEGAL_CONTACT.grievanceOfficer.name || null,
  email: LEGAL_CONTACT.grievanceOfficer.email || LEGAL_CONTACT.email || null,
  phone: LEGAL_CONTACT.grievanceOfficer.phone || null,
});
const who = () => ({ operator: LEGAL_CONTACT.operator || null, email: LEGAL_CONTACT.email || null, grievance: grievance() });

/** Complaints section, shared by the privacy policy and the terms (English). */
function grievanceSectionEn(): LegalSection {
  const g = grievance();
  const reach = [g.email, g.phone].filter(Boolean).join(' or ') || 'the contact email shown in the app';
  return {
    title: 'Complaints and Grievance Officer',
    body: [
      g.name
        ? `Our Grievance Officer is ${g.name}. You can reach them at ${reach}.`
        : `For complaints, contact our Grievance Officer at ${reach}.`,
      '• We acknowledge a complaint within 24 hours and resolve it within 15 days.',
      '• If you ask us to remove something posted in the app because it breaks the law or our rules, for example because it invades someone’s privacy, impersonates someone or is obscene, we act within 72 hours.',
      '• If you are not satisfied with the Grievance Officer’s decision, you can appeal to the Grievance Appellate Committee within 30 days.',
    ],
  };
}
const operator = () => LEGAL_CONTACT.operator || 'the Chalega Kolkata team';
const email = () => LEGAL_CONTACT.email || 'the contact email shown in the app';

export function privacySections(language: LegalLanguage = 'en'): LegalSection[] {
  if (showsTranslation(language)) return language === 'bn' ? privacySectionsBn(who()) : privacySectionsHi(who());
  return [
    {
      title: 'Who we are',
      body: [
        `Chalega Kolkata is run by ${operator()}. In this policy, “we” means them. You can reach us at ${email()}.`,
        'This policy explains what the app collects, why, who else receives it, and the choices you have. It covers the Chalega Kolkata app and the website at chalegaindia.vercel.app.',
      ],
    },
    {
      title: 'What stays on your phone',
      body: [
        'Some health features keep everything on your phone. We never receive this information, and it is lost if you uninstall the app or change phones:',
        '• Sleep log and mood journal',
        '• Medical records, medicines and their reminders',
        '• Medical documents and photos you add',
        '• Fitness programme progress',
        'Face ID or fingerprint unlock is handled by your phone. The app only learns whether it worked.',
      ],
    },
    {
      title: 'What we collect',
      body: [
        '• Account: your email address and password (stored only in a scrambled form we cannot read).',
        '• Profile: your name, username, area or ward, age, gender, height and daily step goal, if you add them.',
        '• Activity: daily step counts (counted by your phone’s motion sensor, or read from Health Connect if you connect it), missions, points, rewards, competitions, challenges you join, walk groups, family circles and events you say you’re going to.',
        '• Health, if you add it: your date of birth, activity level, health goal, target weight, and water and sleep goals; measurements you log (weight, waist, blood pressure, resting heart rate, blood glucose and any note); your food diary (what you ate, how much and at which meal); and daily check-ins (mood, water, sleep and activity). We use these only for the health features you use. Family circle members see only what you choose to share.',
        '• Orders: the name, phone number and delivery address you enter at checkout, what you order, and the payment status. If you tap to pin your location at checkout, we also receive that point so the delivery partner can find you.',
        '• Find my ward: if you use it, your location is sent once to look up your KMC ward.',
        '• Selling and delivering: if you sell food, produce or skills, or deliver orders, the business details you give us (such as your kitchen or shop name, FSSAI number, vehicle and phone number) and your sales and payouts.',
        '• Delivery partners’ location: while you are online as a delivery partner, your location, including when the app is in the background, so we can offer you nearby jobs. We stop collecting it when you go offline.',
        '• Referrals: the referral code you used, if any.',
      ],
    },
    {
      title: 'Health Connect (Android)',
      body: [
        'If you tap Connect on the Walk screen, Chalega asks Android for permission to read your steps from Health Connect. We read only today’s total step count, and only while you use the app. We never read other health data from Health Connect and never write to it.',
        'We save that number as your daily steps, the same as steps counted in the app, and use it only for walking features: your goal, streak, missions, points and challenge totals. We do not share it, sell it or use it for advertising.',
        'You can stop at any time with Turn off on the Walk screen, or remove the permission in Health Connect.',
        'Chalega’s use of information received from Health Connect follows the Health Connect Permissions policy, including its Limited Use requirements.',
      ],
    },
    {
      title: 'What we don’t collect',
      body: [
        '• Card, UPI or bank details. Payments are handled by Razorpay. We receive only a payment reference and whether it succeeded.',
        '• Your location, except in the cases above: when you pin it at checkout, use Find my ward, or are online as a delivery partner. The weather card uses a fixed point in Kolkata, not your position.',
        '• Your contacts, microphone or call history.',
      ],
    },
    {
      title: 'Why we use it',
      body: [
        '• To run your account and the features you use: steps, points, rewards, competitions, family circles, challenges and events.',
        '• To take, deliver and support your orders, and to pay sellers and delivery partners.',
        '• To keep the app safe and fair, for example to stop points abuse.',
        '• To meet legal duties such as tax and accounting records.',
        'We do not sell your personal data, and we do not use your health information for advertising.',
      ],
    },
    {
      title: 'Who else receives it',
      body: [
        '• Supabase stores the app’s database and accounts for us.',
        '• Razorpay processes online payments.',
        '• Google AdMob shows the optional rewarded ads on the Rewards screen. The app asks Google for non-personalised ads only. Google receives your device’s advertising information and a random account code so it can confirm you finished an ad. Google’s own privacy policy applies to that.',
        '• Open Food Facts receives the barcode number when you scan a food product. Nothing else about you is sent.',
        '• Vercel hosts our website.',
        '• For an order: the seller or kitchen and the delivery partner see your name, phone number and delivery address.',
        '• Family circle members see only what you choose to share. In challenges and events, other people see only totals and counts, never who took part.',
        '• Authorities, if the law requires it.',
      ],
    },
    {
      title: 'How long we keep it',
      body: [
        'We keep your account data until you delete your account. Order, payment and payout records are kept for as long as Indian tax and accounting law requires, with your name and contact details removed once you delete your account.',
      ],
    },
    {
      title: 'Your choices and rights',
      body: [
        'Under India’s Digital Personal Data Protection Act, 2023, you can:',
        '• See and correct your profile in More → Profile settings.',
        '• Ask for a copy of the personal data we hold about you.',
        '• Delete your account and its data in More → Delete my account. If you can’t sign in, email us from the address you signed up with and we will delete it within 30 days.',
        '• Withdraw consent, for example by leaving a family circle, going offline as a delivery partner, or turning off location in your phone’s settings.',
        '• Name someone to act for you if you die or cannot act yourself.',
        `Send requests and complaints to ${email()}. We reply within 30 days. If you are not satisfied, you can complain to the Data Protection Board of India.`,
      ],
    },
    {
      title: 'Children',
      body: [
        'Chalega Kolkata is for people aged 18 and over. If you believe a child under 18 has created an account, contact us and we will delete it.',
      ],
    },
    {
      title: 'Security',
      body: [
        'Data is sent over encrypted connections. Each person can reach only their own records, and staff access is limited to admins who need it. No system is perfectly secure. If a breach affects you, we will tell you and the Data Protection Board as the law requires.',
      ],
    },
    grievanceSectionEn(),
    {
      title: 'Changes to this policy',
      body: [
        'If we change this policy, we will update the date below and, for important changes, tell you in the app before they apply.',
      ],
    },
  ];
}

export function termsSections(language: LegalLanguage = 'en'): LegalSection[] {
  if (showsTranslation(language)) return language === 'bn' ? termsSectionsBn(who()) : termsSectionsHi(who());
  return [
    {
      title: 'About these terms',
      body: [
        `These terms are an agreement between you and the operator of Chalega Kolkata, ${operator()}. By creating an account or using the app, you agree to them and to our privacy policy.`,
        'You must be 18 or older to create an account.',
      ],
    },
    {
      title: 'Health information is not medical advice',
      body: [
        'The app’s health tips, daily plans, fitness programmes, BMI and other results are general information to help you build healthy habits. They are not a diagnosis or treatment, and they do not replace a doctor.',
        'Talk to a doctor before starting exercise if you have a health condition, are pregnant, or are unsure. Stop and get help if you feel chest pain, faintness or severe breathlessness.',
        'In an emergency, call 112.',
      ],
    },
    {
      title: 'Your account',
      body: [
        'Keep your password private and give accurate details. You are responsible for what happens in your account. Tell us at once if you think someone else is using it.',
      ],
    },
    {
      title: 'Points and rewards',
      body: [
        '• Chalega Points are a reward for taking part. They have no cash value, cannot be sold or transferred, and are not money.',
        '• We may change how points are earned, the rewards on offer, and their point costs.',
        '• We may remove points or cancel rewards gained by cheating, for example faking steps or using more than one account.',
      ],
    },
    {
      title: 'Shop and orders',
      body: [
        '• Prices, delivery fees and availability are shown before you pay and may change before you order.',
        '• Online payments go through Razorpay and are also subject to its terms.',
        '• Cancellation and refund options are shown on your order. If something is wrong with an order, contact us through the order screen.',
      ],
    },
    {
      title: 'Community market, home kitchens and skills',
      body: [
        'Some products, meals and services come from independent local growers, home cooks and skilled workers, not from us. They are responsible for what they sell, including food safety, hygiene and any licences such as FSSAI registration. We check sellers before approving them, and we may pause or remove a seller.',
      ],
    },
    {
      title: 'Delivery partners',
      body: [
        'Delivery partners are independent and choose when to go online. Earnings and payouts are shown in the app. Partners must follow traffic laws and keep their documents valid.',
      ],
    },
    {
      title: 'Community events',
      body: [
        'Events are run by the organisers named on them. Attending is your choice and at your own risk. An organiser may change or cancel an event.',
      ],
    },
    {
      title: 'Using the app fairly',
      body: [
        'Do not misuse the app: no fake accounts, cheating, harassment, false listings, or attempts to break or overload it. We may suspend or close accounts that do.',
      ],
    },
    {
      title: 'Ads',
      body: [
        'The Rewards screen offers optional ads that earn points. Watching them is your choice. Ads are never shown on health screens.',
      ],
    },
    {
      title: 'Our responsibility',
      body: [
        'We work to keep the app accurate and available, but we provide it “as is” and cannot promise it will always work without errors. As far as the law allows, we are not responsible for indirect losses. Nothing in these terms limits your rights under Indian consumer law.',
      ],
    },
    {
      title: 'Ending your account',
      body: [
        'You can stop using the app and delete your account at any time in More → Delete my account. We may close accounts that break these terms.',
      ],
    },
    {
      title: 'Law and disputes',
      body: [
        `These terms are governed by the laws of India, and the courts in Kolkata have jurisdiction. Please contact us first at ${email()}. We will try to resolve the problem with you.`,
      ],
    },
    grievanceSectionEn(),
    {
      title: 'Changes to these terms',
      body: [
        'If we change these terms, we will update the date below and, for important changes, tell you in the app before they apply.',
      ],
    },
  ];
}
