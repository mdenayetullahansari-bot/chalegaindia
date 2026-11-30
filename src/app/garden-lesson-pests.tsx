import React from 'react';

import { LessonScreen } from '@/components/garden/LessonScreen';
import type { LessonContent } from '@/components/garden/LessonScreen';

// Lesson text is unchanged from the original screen (see app-backups/ui-redesign-20261129).
const LESSON: LessonContent = {
  slug: "pests-and-plant-problems",
  completeRoute: "/garden-lesson-complete?lesson=pests-and-plant-problems",
  errLabel: "Pests lesson completion error:",
  eyebrow: "GARDENVERSE • BEGINNER",
  title: "Pests & Plant Problems",
  intro: "Learn what to look for when leaves change colour, curl, develop spots or show signs of damage.",
  infoTitle: "🐛 Observe before you act",
  infoText: "A damaged leaf does not always mean you have a pest problem. Check the plant, soil, light and watering conditions before deciding what action to take.",
  sectionTitle: "5 things to remember",
  points: [
    {
      emoji: "👀",
      title: "1. Inspect your plant",
      text: "Look at the leaves, stems and soil regularly. Early observation can help you notice changes before they become a bigger problem."
    },
    {
      emoji: "🍃",
      title: "2. Check the leaves",
      text: "Curling, spots, holes or unusual colour can have different causes. Look closely before assuming it is an insect."
    },
    {
      emoji: "💧",
      title: "3. Check watering",
      text: "Too much or too little water can cause stress. Check the soil moisture and drainage before changing your routine."
    },
    {
      emoji: "☀️",
      title: "4. Check the growing conditions",
      text: "Light, airflow, temperature and overcrowding can all affect plant health. Make sure the plant has suitable conditions for growth."
    },
    {
      emoji: "🌱",
      title: "5. Act gently",
      text: "Remove badly damaged leaves when appropriate and keep affected plants under observation. Avoid using treatments before you understand the problem."
    }
  ],
  actionEyebrow: "TRY THIS TODAY",
  actionTitle: "Inspect one plant carefully.",
  actionText: "Choose one plant at home and inspect its leaves, stems and soil. Look for anything unusual and note what you observe before taking action.",
  button: "LESSON COMPLETE ✓",
  footer: "🐛 Notice first. Understand the problem. Then act."
};

export default function GardenLessonPests() {
  return <LessonScreen lesson={LESSON} />;
}
