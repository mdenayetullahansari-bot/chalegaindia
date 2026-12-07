/**
 * Health education (Milestone 6): short, plain-language topics with key
 * facts, everyday tips, when to see a doctor, emergency signs, a link to the
 * matching tool in the app, and sources.
 *
 * Content rules
 * - General information for adults, written for India. It never diagnoses
 *   or tells anyone to change treatment.
 * - Every number in "facts" comes from one of the listed sources. Thresholds
 *   match the daily plan rules (src/lib/health/rules.ts).
 * - Emergency number: 112 (all emergencies) or 108 (ambulance).
 *
 * Topic keys are used in links (/health-topic?topic=Heart) and by missions;
 * keep existing keys unchanged.
 */
import type { IconName, Tone } from '@/ui';
import { HELPLINE } from '@/services/moodJournalService';

export type TopicKey = 'Heart' | 'BloodPressure' | 'Sugar' | 'Diet' | 'Water' | 'Walking' | 'Sleep' | 'Mind';

export type ToolRoute =
  | '/body-measurements'
  | '/food-diary'
  | '/walking'
  | '/sleep'
  | '/mood-journal'
  | '/breathing'
  | '/bmi'
  | '/daily-health-checkin';

export type HealthTopic = {
  key: TopicKey;
  icon: IconName;
  tone: Tone;
  title: string;
  /** One line for the Health tab grid. */
  short: string;
  subtitle: string;
  facts: string[];
  tips: string[];
  seeDoctor: string[];
  /** Signs that need help now, if the topic has any. */
  emergency?: {
    title: string;
    signs: string[];
    action: string;
    /** Number for the call button; 112 unless set. */
    call?: { label: string; number: string };
  };
  tool?: { label: string; route: ToolRoute };
  /** "Publisher – page title". */
  sources: { name: string; url: string }[];
};

/**
 * A topic's text in another language (education.bn.ts, education.hi.ts).
 * Keys, icons, tool routes, call numbers and sources stay in HEALTH_TOPICS.
 */
export type TopicText = Pick<HealthTopic, 'title' | 'short' | 'subtitle' | 'facts' | 'tips' | 'seeDoctor'> & {
  emergency?: { title: string; signs: string[]; action: string; callLabel?: string };
  toolLabel?: string;
};

/** The topic with its text replaced by `text` (when given). */
export function withTopicText(topic: HealthTopic, text: TopicText | undefined): HealthTopic {
  if (!text) return topic;
  const e = topic.emergency;
  return {
    ...topic,
    title: text.title,
    short: text.short,
    subtitle: text.subtitle,
    facts: text.facts,
    tips: text.tips,
    seeDoctor: text.seeDoctor,
    emergency:
      e && text.emergency
        ? {
            ...e,
            title: text.emergency.title,
            signs: text.emergency.signs,
            action: text.emergency.action,
            call: e.call ? { ...e.call, label: text.emergency.callLabel ?? e.call.label } : undefined,
          }
        : e,
    tool: topic.tool ? { ...topic.tool, label: text.toolLabel ?? topic.tool.label } : undefined,
  };
}

const EMERGENCY_ACTION = 'Call 112 or 108 for an ambulance now. Don’t drive yourself.';

const WHO = (page: string, name: string) => ({
  name: `World Health Organization – ${name}`,
  url: `https://www.who.int/news-room/fact-sheets/detail/${page}`,
});

export const HEALTH_TOPICS: HealthTopic[] = [
  {
    key: 'Heart',
    icon: 'heart',
    tone: 'danger',
    title: 'Heart & stroke',
    short: 'Protect your heart; know the warning signs.',
    subtitle: 'Heart disease and stroke are among the biggest causes of death in India, and much of the risk can be lowered.',
    facts: [
      'Raised blood pressure, tobacco, unhealthy food, too little activity and too much alcohol are the main risks that you can change.',
      'Adults should eat less than 5 g of salt a day – about one level teaspoon, including salt already in food.',
      'Tobacco in any form, including bidi, gutka and khaini, raises the risk. Stopping helps at any age.',
    ],
    tips: [
      'Walk or stay active for at least 150 minutes a week.',
      'Cook with less salt and go easy on pickles, papad, chips and namkeen.',
      'Fill half your plate with vegetables and fruit.',
      'Check your blood pressure, sugar and weight regularly.',
      'For free help to quit tobacco, call the National Tobacco Quitline: 1800-11-2356.',
    ],
    seeDoctor: [
      'Chest discomfort, breathlessness or unusual tiredness when you walk or climb stairs.',
      'Swelling of the feet or ankles, or a racing or irregular heartbeat.',
      'A family history of heart disease at a young age.',
    ],
    emergency: {
      title: 'Heart attack or stroke: get help now',
      signs: [
        'Pain, pressure or tightness in the chest, which may spread to the arm, jaw, neck or back.',
        'Sudden breathlessness, cold sweat, nausea or light-headedness.',
        'Face drooping on one side, weakness in an arm or leg, or slurred or strange speech.',
        'Sudden trouble seeing, a severe headache, or loss of balance.',
      ],
      action: `${EMERGENCY_ACTION} Note the time the signs started.`,
    },
    tool: { label: 'Log blood pressure', route: '/body-measurements' },
    sources: [
      WHO('cardiovascular-diseases-(cvds)', 'Cardiovascular diseases'),
      WHO('salt-reduction', 'Salt reduction'),
      { name: 'American Heart Association – Heart attack and stroke symptoms', url: 'https://www.heart.org/en/about-us/heart-attack-and-stroke-symptoms' },
      { name: 'Ministry of Health – National Tobacco Control Programme', url: 'https://ntcp.mohfw.gov.in/' },
    ],
  },
  {
    key: 'BloodPressure',
    icon: 'pulse',
    tone: 'info',
    title: 'Blood pressure',
    short: 'What the numbers mean and how to measure.',
    subtitle: 'High blood pressure usually has no symptoms. Measuring it is the only way to know.',
    facts: [
      'Below 120/80 mmHg is normal.',
      'High blood pressure means 140/90 or more on repeated readings, on different days.',
      '180/120 or more is dangerously high.',
      'Less salt, regular activity, a healthy weight, less alcohol and no tobacco all help lower it.',
    ],
    tips: [
      'Sit quietly for 5 minutes first, with your back supported and feet flat on the floor.',
      'Rest your arm on a table at heart level, with the cuff on bare skin.',
      'Skip tea, coffee, smoking and exercise for 30 minutes before you measure.',
      'Take 2 readings a minute apart and write both down.',
      'Measure at the same times of day, and take your readings to your doctor.',
    ],
    seeDoctor: [
      'Your readings are often 140/90 or higher.',
      'You take blood pressure medicine and your readings stay high, or you feel dizzy.',
      'Never stop or change blood pressure medicines without asking your doctor.',
    ],
    emergency: {
      title: 'Very high reading with symptoms',
      signs: [
        '180/120 or more, together with chest pain, breathlessness, back pain, numbness or weakness, a change in vision, or trouble speaking.',
      ],
      action: `${EMERGENCY_ACTION} With no symptoms, rest for 5 minutes, measure again, and call your doctor today if it is still that high.`,
    },
    tool: { label: 'Log a reading', route: '/body-measurements' },
    sources: [
      WHO('hypertension', 'Hypertension'),
      {
        name: 'American Heart Association – Understanding blood pressure readings',
        url: 'https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings',
      },
      {
        name: 'American Heart Association – Monitoring your blood pressure at home',
        url: 'https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings/monitoring-your-blood-pressure-at-home',
      },
    ],
  },
  {
    key: 'Sugar',
    icon: 'beaker',
    tone: 'warning',
    title: 'Blood sugar & diabetes',
    short: 'Ranges, low sugar and prevention.',
    subtitle: 'Type 2 diabetes is common in India, often starts without symptoms, and can often be prevented or delayed.',
    facts: [
      'Fasting blood sugar below 100 mg/dL is normal.',
      '100–125 mg/dL is prediabetes. 126 or more on two tests is diabetes.',
      'An HbA1c of 6.5% or more also means diabetes. A doctor confirms the diagnosis.',
      'Below 70 mg/dL is low sugar, which can be dangerous, especially for people on insulin or some tablets.',
      'Government health centres offer free diabetes and blood pressure screening for adults aged 30 and over.',
    ],
    tips: [
      'Choose whole grains, millets, pulses and vegetables over refined flour, white rice and sweets.',
      'Drink water instead of sweet drinks and packaged juices.',
      'A 10–15 minute walk after meals helps keep sugar steady.',
      'Keep to a healthy weight; even a small loss helps.',
      'If you take diabetes medicine, eat at regular times and carry something sweet.',
    ],
    seeDoctor: [
      'You are very thirsty, pass urine often, lose weight without trying, or have wounds that heal slowly.',
      'Your fasting readings are 126 or more, or any reading is 200 or more.',
      'You have low sugar more than once, or your readings change after a medicine change.',
    ],
    emergency: {
      title: 'Low sugar or very high sugar',
      signs: [
        'Low (below 70): shaking, sweating, a fast heartbeat, confusion. Have 15 g of quick sugar now – half a glass of juice or 3 teaspoons of sugar in water – and check again after 15 minutes.',
        'Very high (300 or more) with vomiting, deep or fast breathing, or drowsiness.',
      ],
      action: `If someone is confused, can’t swallow safely or is unconscious, give nothing by mouth. ${EMERGENCY_ACTION}`,
    },
    tool: { label: 'Log blood sugar', route: '/body-measurements' },
    sources: [
      WHO('diabetes', 'Diabetes'),
      { name: 'American Diabetes Association – Diagnosis', url: 'https://diabetes.org/about-diabetes/diagnosis' },
      {
        name: 'American Diabetes Association – Hypoglycaemia (low blood sugar)',
        url: 'https://diabetes.org/living-with-diabetes/treatment-care/hypoglycemia',
      },
    ],
  },
  {
    key: 'Diet',
    icon: 'nutrition',
    tone: 'success',
    title: 'Eat better',
    short: 'A balanced Indian plate, day by day.',
    subtitle: 'Small, steady changes to everyday meals matter more than strict diets.',
    facts: [
      'A healthy diet has plenty of vegetables, fruit, pulses, whole grains and nuts.',
      'Keep salt under 5 g a day.',
      'Keep added sugar and highly processed foods to a minimum.',
      'Children, pregnant women and older adults have extra needs. Ask a doctor or dietitian.',
    ],
    tips: [
      'Fill half your plate with vegetables and fruit, a quarter with grains or millets, and a quarter with dal, beans, eggs, fish or meat.',
      'Mix your grains: try millets such as ragi, jowar and bajra, and brown or hand-pounded rice.',
      'Use less oil and avoid reusing oil from deep frying.',
      'Read labels on packets. Lots of salt, sugar or fat means it is an occasional food.',
      'Have curd, buttermilk or milk every day if they suit you.',
    ],
    seeDoctor: [
      'You lose weight without trying, or find it hard to swallow.',
      'You have diabetes, kidney disease or high blood pressure and want a diet plan that fits.',
    ],
    tool: { label: 'Open the food diary', route: '/food-diary' },
    sources: [
      WHO('healthy-diet', 'Healthy diet'),
      WHO('salt-reduction', 'Salt reduction'),
      { name: 'ICMR – National Institute of Nutrition (Dietary Guidelines for Indians)', url: 'https://www.nin.res.in/' },
    ],
  },
  {
    key: 'Water',
    icon: 'water',
    tone: 'info',
    title: 'Water & heat',
    short: 'Stay hydrated, and stay safe in hot weather.',
    subtitle: 'Kolkata summers are hot and humid. Water needs go up with heat and activity.',
    facts: [
      'How much water you need depends on your body, the weather and how active you are. 8 glasses is a common everyday target, not a rule.',
      'For loose motions or vomiting, oral rehydration solution (ORS) replaces lost water and salts better than plain water.',
      'Heatstroke is an emergency. Older people, young children, outdoor workers and people with long-term illness are most at risk.',
    ],
    tips: [
      'Keep a bottle with you, and drink before you feel very thirsty.',
      'In hot weather, walk early in the morning or in the evening, and rest in the shade.',
      'Choose water, buttermilk, lemon water or coconut water over sweet fizzy drinks.',
      'Pale yellow urine usually means you are drinking enough.',
      'If you have heart or kidney disease, ask your doctor how much to drink.',
    ],
    seeDoctor: [
      'Loose motions or vomiting for more than a day, or blood in your stool.',
      'Very little urine, or you feel dizzy when you stand up.',
    ],
    emergency: {
      title: 'Signs of heatstroke',
      signs: [
        'Very high body temperature with hot skin, confusion, fainting, fits, or no longer sweating.',
      ],
      action: `${EMERGENCY_ACTION} Meanwhile, move the person to shade, loosen their clothes, and cool them with water and fanning.`,
    },
    tool: { label: 'Log water in your check-in', route: '/daily-health-checkin' },
    sources: [
      WHO('climate-change-heat-and-health', 'Heat and health'),
      WHO('diarrhoeal-disease', 'Diarrhoeal disease'),
    ],
  },
  {
    key: 'Walking',
    icon: 'walk',
    tone: 'primary',
    title: 'Keep moving',
    short: 'How much activity you need, and how to start.',
    subtitle: 'Some activity is better than none, and more is better still.',
    facts: [
      'Adults should get 150–300 minutes of moderate activity, such as brisk walking, every week.',
      'Exercises that strengthen your muscles help on 2 or more days a week.',
      'Long hours of sitting are bad for health. Breaking them up helps.',
      'Older adults also gain from balance exercises, which help prevent falls.',
    ],
    tips: [
      'Start where you are. Add 5–10 minutes a day each week.',
      'Brisk walking means you can talk, but not sing.',
      'Get up and move for a few minutes every hour you sit.',
      'Walk with family, friends or a walking group to keep it going.',
      'Wear comfortable shoes and avoid the hottest part of the day.',
    ],
    seeDoctor: [
      'Before starting if you have heart disease, chest pain, or uncontrolled blood pressure or sugar.',
      'Joint pain that lasts after walking.',
    ],
    emergency: {
      title: 'Stop and get help',
      signs: ['Chest pain or pressure, severe breathlessness, or feeling faint while you are active.'],
      action: `Stop right away and rest. If it doesn’t settle within a few minutes: ${EMERGENCY_ACTION}`,
    },
    tool: { label: 'Start a walk', route: '/walking' },
    sources: [WHO('physical-activity', 'Physical activity')],
  },
  {
    key: 'Sleep',
    icon: 'moon',
    tone: 'info',
    title: 'Better sleep',
    short: 'How much you need and how to sleep better.',
    subtitle: 'Good sleep helps your mood, weight, blood pressure and blood sugar.',
    facts: [
      'Adults aged 18 to 60 should sleep 7 hours or more a night, regularly.',
      'Loud snoring with pauses in breathing, or gasping at night, can be sleep apnoea, which a doctor can treat.',
    ],
    tips: [
      'Go to bed and wake up at about the same time every day, including weekends.',
      'Keep your bedroom dark, quiet and cool.',
      'Put your phone away 30–60 minutes before bed.',
      'Avoid tea, coffee and cola in the late afternoon and evening, and heavy meals close to bedtime.',
      'Get daylight and some activity during the day.',
    ],
    seeDoctor: [
      'Trouble sleeping on most nights for more than a few weeks.',
      'Loud snoring, pauses in breathing, or feeling very sleepy during the day.',
    ],
    tool: { label: 'Open the sleep log', route: '/sleep' },
    sources: [
      {
        name: 'Sleep (journal), 2015 – Recommended amount of sleep for a healthy adult (AASM and Sleep Research Society)',
        url: 'https://doi.org/10.5665/sleep.4716',
      },
    ],
  },
  {
    key: 'Mind',
    icon: 'happy',
    tone: 'streak',
    title: 'Mind & mood',
    short: 'Looking after your mental health.',
    subtitle: 'Everyone has hard days. Help is available, and asking for it is a strength.',
    facts: [
      'Depression is common and treatable. Feeling low or losing interest in things most days for 2 weeks or more is a reason to get help.',
      `${HELPLINE.name} (${HELPLINE.number} or ${HELPLINE.altNumber}) is the Government of India’s free, confidential mental health helpline. It is open 24 hours a day, in many languages.`,
    ],
    tips: [
      'Talk to someone you trust about how you feel.',
      'Keep a routine: regular sleep, meals and some movement every day.',
      'Spend a little time outdoors and with people you like.',
      'Slow breathing for a few minutes can calm you when you feel stressed.',
      'Go easy on alcohol, which makes low mood worse.',
    ],
    seeDoctor: [
      'You feel low, anxious or hopeless most days for 2 weeks or more.',
      'Your feelings make it hard to work, study or look after yourself.',
    ],
    emergency: {
      title: 'If you are thinking of harming yourself',
      signs: ['Thoughts of ending your life or harming yourself.'],
      action: `Please reach out now: call ${HELPLINE.name} on ${HELPLINE.number}, or call 112. Stay with someone you trust.`,
      call: { label: `Call ${HELPLINE.name} (${HELPLINE.number})`, number: HELPLINE.number },
    },
    tool: { label: 'Try a breathing exercise', route: '/breathing' },
    sources: [
      WHO('depression', 'Depression'),
      { name: `Ministry of Health and Family Welfare – ${HELPLINE.name}`, url: HELPLINE.url },
    ],
  },
];

export const topicByKey = (key: string | undefined): HealthTopic =>
  HEALTH_TOPICS.find((t) => t.key === key) ?? HEALTH_TOPICS[0];
