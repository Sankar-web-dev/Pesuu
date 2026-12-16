export const DAILY_COMMUNICATION_TIPS: string[] = [
  'Pause for a brief second before answering instead of rushing with filler words like "umm" or "like".',
  'Use past simple verbs consistently when telling stories about yesterday or last week.',
  'Keep sentences short and clear—two crisp sentences are easier to follow than one long run-on sentence.',
  'Ask open-ended follow-up questions ("How did you feel about that?") to keep conversations flowing naturally.',
  'Replace repeated "very + adjective" phrases with stronger single words like "excellent", "exhausted", or "crucial".',
  'Listen actively to your partner and paraphrase one key idea before adding your own opinion.',
  'When describing your goals or work, structure your answer in three parts: context, action, and result.',
  'Speak at a steady, comfortable pace—clarity always matters more than speaking fast.',
];

export function getDailyTip(date = new Date()): string {
  const dayOfYear = Math.floor(
    (date.getTime() - new Date(date.getFullYear(), 0, 0).getTime()) / 86400000
  );
  return DAILY_COMMUNICATION_TIPS[dayOfYear % DAILY_COMMUNICATION_TIPS.length];
}
