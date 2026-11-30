import React from 'react';

import { LessonScreen } from '@/components/garden/LessonScreen';
import type { LessonContent } from '@/components/garden/LessonScreen';

// Lesson text is unchanged from the original screen (see app-backups/ui-redesign-20261129).
const LESSON: LessonContent = {
  slug: "how-to-water",
  completeRoute: "/garden-lesson-complete?lesson=how-to-water",
  errLabel: "Water lesson completion error:",
  eyebrow: "GARDENVERSE • BEGINNER",
  title: "How to Water",
  intro: "Learn when to water your plants and how to avoid overwatering.",
  infoTitle: "💧 Start with the soil",
  infoText: "Good watering is not about following a fixed daily schedule. Check the soil and the plant before deciding whether it needs water.",
  sectionTitle: "4 things to remember",
  points: [
    {
      emoji: "👆",
      title: "1. Check the soil",
      text: "Touch the top layer of soil. If it is still damp, your plant may not need more water yet."
    },
    {
      emoji: "💦",
      title: "2. Water thoroughly",
      text: "When watering is needed, water evenly so the root area receives moisture rather than only wetting the surface."
    },
    {
      emoji: "🪴",
      title: "3. Let excess water escape",
      text: "Containers should have drainage holes. Standing water around roots can create problems."
    },
    {
      emoji: "☀️",
      title: "4. Watch the conditions",
      text: "Heat, sunlight, plant size, pot size and weather can change how quickly soil dries."
    }
  ],
  actionEyebrow: "TRY THIS TODAY",
  actionTitle: "Check before you water.",
  actionText: "Choose one plant at home. Check its soil with your finger and observe whether it actually needs water before watering it.",
  button: "LESSON COMPLETE ✓",
  footer: "🌱 Water with care. Let your plants tell you what they need."
};

export default function GardenLessonWater() {
  return <LessonScreen lesson={LESSON} />;
}
