import React from 'react';

import { LessonScreen } from '@/components/garden/LessonScreen';
import type { LessonContent } from '@/components/garden/LessonScreen';

// Lesson text is unchanged from the original screen (see app-backups/ui-redesign-20261129).
const LESSON: LessonContent = {
  slug: "composting-101",
  completeRoute: "/garden-lesson-complete?lesson=composting-101",
  errLabel: "Compost lesson completion error:",
  eyebrow: "GARDENVERSE • BEGINNER",
  title: "Composting 101",
  intro: "Learn how everyday organic waste can become a useful resource for your garden.",
  infoTitle: "♻️ Turn waste into a resource",
  infoText: "Composting is a natural process where suitable organic materials break down and become a soil-friendly resource for plants.",
  sectionTitle: "5 things to remember",
  points: [
    {
      emoji: "🥬",
      title: "1. Use suitable organic material",
      text: "Fruit and vegetable scraps, dry leaves and other suitable plant material can become part of a composting routine."
    },
    {
      emoji: "🍂",
      title: "2. Balance wet and dry material",
      text: "Fresh kitchen scraps are generally wetter, while dry leaves and other dry material help create a better mix."
    },
    {
      emoji: "💨",
      title: "3. Give it air",
      text: "Good airflow helps the composting process. Avoid creating a completely sealed, waterlogged mass."
    },
    {
      emoji: "💧",
      title: "4. Keep moisture balanced",
      text: "Compost should have some moisture, but excessive water can create unpleasant conditions and slow the process."
    },
    {
      emoji: "🌱",
      title: "5. Be patient",
      text: "Composting takes time. Regular observation and a balanced mix help organic material gradually break down."
    }
  ],
  actionEyebrow: "TRY THIS TODAY",
  actionTitle: "Start separating your scraps.",
  actionText: "Choose a small container for suitable fruit and vegetable scraps and begin separating them from your regular waste.",
  button: "LESSON COMPLETE ✓",
  footer: "♻️ Less waste. Healthier soil. Greener homes."
};

export default function GardenLessonCompost() {
  return <LessonScreen lesson={LESSON} />;
}
