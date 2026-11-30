import React from 'react';

import { LessonScreen } from '@/components/garden/LessonScreen';
import type { LessonContent } from '@/components/garden/LessonScreen';

// Lesson text is unchanged from the original screen (see app-backups/ui-redesign-20261129).
const LESSON: LessonContent = {
  slug: "choose-the-right-pot",
  completeRoute: "/garden-lesson-complete?lesson=choose-the-right-pot",
  errLabel: "Lesson completion error:",
  eyebrow: "GARDENVERSE • BEGINNER",
  title: "Choose the Right Pot",
  intro: "The right container gives your plant enough space, drainage and room to grow.",
  infoTitle: "🪴 Start with the container",
  infoText: "A good pot is not just about appearance. Size, drainage and material can all affect how well a plant grows.",
  sectionTitle: "4 things to check",
  points: [
    {
      emoji: "📏",
      title: "1. Size",
      text: "Choose a pot that gives the roots enough room without being unnecessarily large."
    },
    {
      emoji: "💧",
      title: "2. Drainage",
      text: "Make sure excess water can escape. Waterlogged soil can create problems for plant roots."
    },
    {
      emoji: "🌱",
      title: "3. Root space",
      text: "Think about how large the plant can become and whether the container will support healthy root growth."
    },
    {
      emoji: "🏺",
      title: "4. Material",
      text: "Different pot materials behave differently. Consider weight, heat, moisture and where the pot will be kept."
    }
  ],
  actionEyebrow: "TRY THIS TODAY",
  actionTitle: "Check one pot at home.",
  actionText: "Pick one container and check its size and drainage holes. Ask yourself whether it gives the plant enough room to grow.",
  button: "LESSON COMPLETE ✓",
  footer: "🌱 The right pot gives every plant a better start."
};

export default function GardenLessonPot() {
  return <LessonScreen lesson={LESSON} />;
}
