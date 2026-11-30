import React from 'react';

import { LessonScreen } from '@/components/garden/LessonScreen';
import type { LessonContent } from '@/components/garden/LessonScreen';

// Lesson text is unchanged from the original screen (see app-backups/ui-redesign-20261129).
const LESSON: LessonContent = {
  slug: "what-plants-need",
  completeRoute: "/garden-lesson-complete?lesson=what-plants-need",
  errLabel: "Lesson completion error:",
  eyebrow: "GARDENVERSE • BEGINNER",
  title: "What Plants Need",
  intro: "Start with the essentials every plant needs to grow well.",
  infoTitle: "🌱 The basics",
  infoText: "Plants need a few simple things to grow: light, water, air, nutrients and enough space for their roots.",
  sectionTitle: "5 things to remember",
  points: [
    {
      emoji: "☀️",
      title: "1. Light",
      text: "Plants need light to make their food. Check how much sunlight your space receives before choosing a plant."
    },
    {
      emoji: "💧",
      title: "2. Water",
      text: "Water when the plant needs it. Check the soil instead of watering automatically every day."
    },
    {
      emoji: "🌬️",
      title: "3. Air",
      text: "Good airflow helps plants stay healthy. Avoid keeping plants permanently crowded together."
    },
    {
      emoji: "🪴",
      title: "4. Space",
      text: "Give roots enough room and make sure your container has proper drainage."
    },
    {
      emoji: "🌿",
      title: "5. Nutrients",
      text: "Healthy soil provides nutrients that plants need for steady growth. Compost can be part of a healthy soil routine."
    }
  ],
  actionEyebrow: "TRY THIS TODAY",
  actionTitle: "Observe your plant's sunlight.",
  actionText: "Spend a few minutes checking where sunlight reaches your plant and how that changes during the day.",
  button: "LESSON COMPLETE ✓",
  footer: "🌱 One lesson at a time. One plant at a time."
};

export default function GardenLesson() {
  return <LessonScreen lesson={LESSON} />;
}
