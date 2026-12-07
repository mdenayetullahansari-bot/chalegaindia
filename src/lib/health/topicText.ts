/**
 * Health topics in the app language. English text lives in education.ts;
 * Bengali and Hindi in education.bn.ts / education.hi.ts.
 */
import type { Language } from '@/lib/i18n';

import { bnTopics } from './education.bn';
import { hiTopics } from './education.hi';
import { HEALTH_TOPICS, topicByKey, withTopicText, type HealthTopic, type TopicKey, type TopicText } from './education';

const TEXT: Partial<Record<Language, Record<TopicKey, TopicText>>> = { bn: bnTopics, hi: hiTopics };

export const localTopic = (topic: HealthTopic, lang: Language): HealthTopic =>
  withTopicText(topic, TEXT[lang]?.[topic.key]);

export const localTopics = (lang: Language): HealthTopic[] => HEALTH_TOPICS.map((t) => localTopic(t, lang));

export const localTopicByKey = (key: string | undefined, lang: Language): HealthTopic => localTopic(topicByKey(key), lang);
