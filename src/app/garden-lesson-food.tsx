import React from 'react';

import { LessonScreen } from '@/components/garden/LessonScreen';
import type { LessonContent } from '@/components/garden/LessonScreen';

// Lesson text is unchanged from the original screen (see app-backups/ui-redesign-20261129).
const LESSON: LessonContent = {
  slug: "start-growing-food",
  completeRoute: "/garden-lesson-complete?lesson=start-growing-food",
  errLabel: "Food lesson completion error:",
  eyebrow: "GARDENVERSE • BEGINNER",
  title: "Start Growing Food",
  intro: "Discover simple ways to grow herbs and vegetables at home, even when space is limited.",
  infoTitle: "🥬 Start small",
  infoText: "You do not need a large garden to grow food. A balcony, window ledge, terrace or sunny corner can be enough to get started.",
  sectionTitle: "5 things to remember",
  points: [
    {
      emoji: "☀️",
      title: "1. Find enough light",
      text: "Most food plants need good sunlight. Observe your space during the day and choose a location with suitable light."
    },
    {
      emoji: "🪴",
      title: "2. Choose the right container",
      text: "Use a container that gives the roots enough room and has drainage holes so excess water can escape."
    },
    {
      emoji: "🌿",
      title: "3. Start with easy plants",
      text: "Herbs and simple leafy vegetables can be a practical starting point for a beginner gardener."
    },
    {
      emoji: "🌱",
      title: "4. Give roots healthy soil",
      text: "Healthy growing media helps plants establish strong roots. Compost can be part of a good soil routine."
    },
    {
      emoji: "💧",
      title: "5. Watch and learn",
      text: "Check your plants regularly. Their leaves, soil and growth can tell you when something needs attention."
    }
  ],
  actionEyebrow: "TRY THIS TODAY",
  actionTitle: "Choose one food plant.",
  actionText: "Look around your home and choose one sunny place where you could grow a herb or vegetable. Start with one plant and learn from it.",
  button: "LESSON COMPLETE ✓",
  footer: "🥬 Grow a little today. Learn a little every day."
};

export default function GardenLessonFood() {
  return <LessonScreen lesson={LESSON} />;
}
