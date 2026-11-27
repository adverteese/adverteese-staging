/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */

type LucideIcon = any;

export type LabeledItem = {
  label: string;
  value: string;
};

export type MediaBlock = {
  title: string;
  description?: string;
  type: 'image' | 'video';
  src: string;
  alt?: string;
  items?: LabeledItem[];
};

export type FeatureCardData = {
  title: string;
  description: string;
  icon: LucideIcon;
  items: LabeledItem[];
};

export type UsageStep = {
  step: number;
  title: string;
  tag: string;
  description: string;
  bullets: LabeledItem[];
  media?: MediaBlock;
};

export type FeatureDetailCardData = {
  title: string;
  description: string;
  items: LabeledItem[];
};

export type TroubleshootingRowData = {
  issue: string;
  action: string;
  next: string;
  severity: 'high' | 'medium' | 'low';
};

export type FaqEntry = {
  question: string;
  answer: string;
};

export type DocSection = {
  id: string;
  label: string;
};

export type DocNavGroup = {
  title: string;
  sections: string[];
};
