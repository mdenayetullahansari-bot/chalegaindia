import type { Href } from 'expo-router';

import type { IconName } from '@/ui';

/**
 * GardenVerse Learn & Grow catalogue — single source for lesson order,
 * slugs (must match `complete_garden_lesson` / progress RPC data) and routes.
 * Previously duplicated in garden-learn.tsx and garden-lesson-complete.tsx.
 */
export type LessonInfo = {
  slug: string;
  icon: IconName;
  title: string;
  time: string;
  description: string;
  route: Href;
};

export const LESSONS: LessonInfo[] = [
  {
    slug: 'what-plants-need',
    icon: 'leaf',
    title: 'What Plants Need',
    time: '3 min',
    description: 'Learn the basics: light, water, air, nutrients and the right growing space.',
    route: '/garden-lesson?lesson=what-plants-need',
  },
  {
    slug: 'choose-the-right-pot',
    icon: 'flower',
    title: 'Choose the Right Pot',
    time: '3 min',
    description: 'Understand pot size and drainage for healthier roots.',
    route: '/garden-lesson-pot',
  },
  {
    slug: 'how-to-water',
    icon: 'water',
    title: 'How to Water',
    time: '3 min',
    description: 'Learn how to check the soil before watering instead of watering automatically.',
    route: '/garden-lesson-water',
  },
  {
    slug: 'start-growing-food',
    icon: 'nutrition',
    title: 'Start Growing Food',
    time: '5 min',
    description: 'Simple ideas for herbs and vegetables in small Kolkata homes.',
    route: '/garden-lesson-food',
  },
  {
    slug: 'composting-101',
    icon: 'reload-circle',
    title: 'Composting 101',
    time: '5 min',
    description: 'Learn how suitable kitchen and garden waste can become a useful garden resource.',
    route: '/garden-lesson-compost',
  },
  {
    slug: 'pests-and-plant-problems',
    icon: 'bug',
    title: 'Pests & Plant Problems',
    time: '5 min',
    description: 'Learn what to check when leaves change colour, curl or show damage.',
    route: '/garden-lesson-pests',
  },
];

export const lessonBySlug = (slug?: string | null) => LESSONS.find((l) => l.slug === slug);
