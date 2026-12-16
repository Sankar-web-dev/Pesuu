export const TOPIC_PROMPTS: Record<string, string[]> = {
  'General conversation': [
    'How did your week start, and what are you looking forward to?',
    'What is something new you learned or noticed recently?',
    'If you could spend a free afternoon anywhere, what would you do?',
    'What habit has helped you stay productive or calm lately?',
    'Describe a memorable conversation you had with someone recently.',
  ],
  'Self-introduction': [
    'Tell me about yourself, your background, and what you currently do.',
    'What inspired you to choose your current field of study or work?',
    'How would a close friend describe your personality in three words?',
    'What skills are you focusing on developing this year?',
    'Share one personal achievement you feel proud of.',
  ],
  'Interview preparation': [
    'Tell me about yourself in 60 to 90 seconds.',
    'Describe a difficult challenge you faced and how you solved it.',
    'What are your key strengths and one area you are working to improve?',
    'Why are you interested in your target role or industry?',
    'Tell me about a time you worked effectively in a team.',
  ],
  Technology: [
    'What is your opinion about artificial intelligence in everyday life?',
    'Which piece of technology could you not live without, and why?',
    'How has technology changed the way students or professionals learn?',
    'What do you think will be the biggest tech change in the next five years?',
    'Do you prefer learning from videos, articles, or hands-on projects?',
  ],
  Education: [
    'What was your favourite subject in school or college, and why?',
    'Do you think practical experience is more important than theory?',
    'How can schools better prepare students for real-world careers?',
    'Describe a teacher or mentor who had a positive impact on you.',
    'What new skill or subject would you love to learn next?',
  ],
  'Career goals': [
    'Where do you see yourself professionally in the next three years?',
    'What motivates you most when working on a long-term project?',
    'What kind of work environment helps you perform at your best?',
    'How do you handle feedback or constructive criticism at work?',
    'What is one career milestone you hope to achieve soon?',
  ],
  Travel: [
    'What is the most memorable place you have visited so far?',
    'If you could visit any country next year, where would you go and why?',
    'Do you prefer relaxing vacations or adventurous trips?',
    'What local dish or cultural tradition would you recommend to visitors?',
    'Tell a story about an unexpected moment during a journey.',
  ],
  'Movies and entertainment': [
    'What movie, series, or book would you recommend to everyone?',
    'Who is a fictional character you found relatable or inspiring?',
    'Do you prefer watching movies at home or in a cinema?',
    'What kind of music helps you focus or relax?',
    'Describe the plot of your favourite film without giving away the ending.',
  ],
  Hobbies: [
    'What is your favourite hobby, and how did you get started?',
    'How do you usually unwind after a busy day?',
    'Have you picked up any creative or outdoor hobbies recently?',
    'What hobby would you like to try if you had extra free time?',
    'Do you enjoy hobbies you can do solo or with other people?',
  ],
  'Group discussion practice': [
    'Should remote work remain a permanent option for most companies?',
    'Is social media helping or hurting meaningful communication?',
    'How can young professionals balance ambition with mental wellbeing?',
    'Should AI tools be encouraged or limited in university classrooms?',
    'What makes a speaker persuasive without talking over others?',
  ],
  'Random topic': [
    'If you could have dinner with any historical figure, who would it be?',
    'What small daily routine makes the biggest difference in your mood?',
    'Describe your ideal weekend morning from start to finish.',
    'What is one piece of advice you would give your younger self?',
    'If you mastered any language overnight, how would you use it?',
  ],
  'Custom topic': [
    'What drew your interest to this topic today?',
    'Share one real-life example related to your topic.',
    'What question would you like to ask your partner about this topic?',
    'What is the most surprising aspect of this subject?',
    'Summarise your main takeaway in two or three clear sentences.',
  ],
};

export const GENERAL_ICEBREAKERS = [
  'What are your career goals?',
  'Describe your most memorable experience.',
  'What is your biggest achievement so far?',
  'Describe a challenge you recently overcame.',
  'What motivates you to improve your English communication?',
];

export function getPromptsForTopic(topic: string): string[] {
  const exact = TOPIC_PROMPTS[topic];
  if (exact && exact.length > 0) {
    return exact;
  }
  return TOPIC_PROMPTS['Custom topic'];
}
