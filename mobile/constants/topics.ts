export const PROFICIENCY_LEVELS = ['Beginner', 'Intermediate', 'Advanced'] as const;
export type ProficiencyLevel = (typeof PROFICIENCY_LEVELS)[number];

export const COMMUNICATION_GOALS = [
  'Improve grammar',
  'Improve fluency',
  'Interview preparation',
  'Improve vocabulary',
  'Improve confidence',
  'Professional communication',
  'Everyday conversation',
] as const;
export type CommunicationGoal = (typeof COMMUNICATION_GOALS)[number];

export const CONVERSATION_TOPICS = [
  'General conversation',
  'Self-introduction',
  'Interview preparation',
  'Technology',
  'Education',
  'Career goals',
  'Travel',
  'Movies and entertainment',
  'Hobbies',
  'Group discussion practice',
  'Random topic',
  'Custom topic',
] as const;
export type ConversationTopic = (typeof CONVERSATION_TOPICS)[number];

export const AVATAR_PRESETS = [
  { id: 'avatar_1', label: 'Indigo Scholar', color: '#6366F1', initials: 'IS' },
  { id: 'avatar_2', label: 'Teal Speaker', color: '#14B8A6', initials: 'TS' },
  { id: 'avatar_3', label: 'Violet Coach', color: '#8B5CF6', initials: 'VC' },
  { id: 'avatar_4', label: 'Amber Explorer', color: '#F59E0B', initials: 'AE' },
  { id: 'avatar_5', label: 'Emerald Learner', color: '#16A34A', initials: 'EL' },
  { id: 'avatar_6', label: 'Slate Thinker', color: '#475569', initials: 'ST' },
] as const;

export const REPORT_REASONS = [
  'Inappropriate language',
  'Harassment',
  'Abusive behaviour',
  'Spam',
  'Inappropriate conversation',
  'Other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
