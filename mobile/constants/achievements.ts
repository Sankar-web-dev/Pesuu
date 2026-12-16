export interface AchievementDefinition {
  type: string;
  title: string;
  description: string;
  icon: string;
}

export const ACHIEVEMENT_DEFINITIONS: AchievementDefinition[] = [
  {
    type: 'FIRST_CONVERSATION',
    title: 'First Conversation',
    description: 'Completed your very first English speaking session.',
    icon: 'sparkles',
  },
  {
    type: 'THREE_DAY_STREAK',
    title: 'Three-Day Streak',
    description: 'Practised English speaking three days in a row.',
    icon: 'flame',
  },
  {
    type: 'SEVEN_DAY_STREAK',
    title: 'Seven-Day Streak',
    description: 'Kept an active speaking streak for seven consecutive days.',
    icon: 'award',
  },
  {
    type: 'TEN_CONVERSATIONS',
    title: 'Ten Conversations',
    description: 'Completed 10 real-time English practice conversations.',
    icon: 'message-circle',
  },
  {
    type: 'FIFTY_CONVERSATIONS',
    title: 'Fifty Conversations',
    description: 'Completed 50 real-time English practice conversations.',
    icon: 'trophy',
  },
  {
    type: 'ONE_HOUR_PRACTICE',
    title: 'One Hour of Practice',
    description: 'Accumulated 60 minutes of spoken practice time.',
    icon: 'clock',
  },
  {
    type: 'VOCABULARY_EXPLORER',
    title: 'Vocabulary Explorer',
    description: 'Used 100+ unique words in a single conversation.',
    icon: 'book-open',
  },
  {
    type: 'CONSISTENT_LEARNER',
    title: 'Consistent Learner',
    description: 'Practised across at least 5 distinct calendar days.',
    icon: 'calendar-check',
  },
];
