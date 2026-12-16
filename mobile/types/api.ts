export type ProficiencyLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export type ConversationStatus =
  | 'OPEN'
  | 'CONFIRMED'
  | 'WAITING'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'ENDED_EARLY'
  | 'CANCELLED'
  | 'NO_SHOW'
  | 'FAILED';

export interface UserPublicProfile {
  id: string;
  full_name: string;
  username: string;
  avatar_url?: string | null;
  proficiency_level?: string | null;
}

export interface UserSelf {
  id: string;
  full_name: string;
  username: string;
  email: string;
  avatar_url?: string | null;
  proficiency_level?: string | null;
  native_language?: string | null;
  communication_goals: string[];
  preferred_topics: string[];
  timezone: string;
  daily_goal_minutes: number;
  weekly_goal_sessions: number;
  daily_reminder_enabled: boolean;
  daily_reminder_time: string;
  is_active: boolean;
  profile_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: UserSelf;
}

export interface UserStats {
  today_practice_minutes: number;
  total_conversations: number;
  total_practice_minutes: number;
  total_speaking_minutes: number;
  average_score: number | null;
  current_streak_days: number;
  longest_streak_days: number;
}

export interface Conversation {
  id: string;
  creator_id: string;
  accepted_by_id?: string | null;
  creator: UserPublicProfile;
  accepted_by?: UserPublicProfile | null;
  title: string;
  description?: string | null;
  topic: string;
  preferred_level: string;
  scheduled_at: string;
  duration_seconds: number;
  status: ConversationStatus;
  accepted_at?: string | null;
  session_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ConversationListResponse {
  items: Conversation[];
  total: number;
  page: number;
  page_size: number;
}

export interface AcceptResponse {
  conversation: Conversation;
  session_id: string;
}

export interface JoinResponse {
  conversation: Conversation;
  session_id: string;
  session_status: string;
  both_joined: boolean;
  both_consented: boolean;
  max_duration_seconds: number;
}

export interface IceServerConfig {
  urls: string[];
  username?: string | null;
  credential?: string | null;
}

export interface IceConfigResponse {
  ice_servers: IceServerConfig[];
  ttl_seconds: number;
}

export interface CallSession {
  id: string;
  conversation_request_id: string;
  topic: string;
  title: string;
  participant_a: UserPublicProfile;
  participant_b: UserPublicProfile;
  participant_a_joined: boolean;
  participant_b_joined: boolean;
  participant_a_consented: boolean;
  participant_b_consented: boolean;
  started_at?: string | null;
  ended_at?: string | null;
  duration_seconds: number;
  max_duration_seconds: number;
  remaining_seconds: number;
  ended_by_id?: string | null;
  end_reason?: string | null;
  status: string;
  created_at: string;
}

export interface ConsentStatus {
  session_id: string;
  participant_a_consented: boolean;
  participant_b_consented: boolean;
  both_consented: boolean;
  withdrawn: boolean;
  session_status: string;
}

export interface GrammarCorrection {
  original: string;
  corrected: string;
  explanation: string;
}

export interface VocabularySuggestion {
  original_word: string;
  suggested_word: string;
  example: string;
}

export interface PracticeExercise {
  title: string;
  description: string;
}

export interface AIFeedbackPayload {
  overall_score: number;
  performance_level: string;
  summary: string;
  scores: {
    grammar: number;
    vocabulary: number;
    fluency: number;
    sentence_formation: number;
    english_usage: number;
  };
  strengths: string[];
  grammar_corrections: GrammarCorrection[];
  vocabulary_suggestions: VocabularySuggestion[];
  areas_to_improve: string[];
  practice_exercises: PracticeExercise[];
  encouragement: string;
  next_session_focus?: string | null;
}

export interface CommunicationMetrics {
  session_duration_seconds: number;
  speaking_duration_seconds: number;
  total_words: number;
  unique_words: number;
  vocabulary_diversity: number;
  words_per_minute: number;
  long_pauses_count: number;
  average_pause_seconds: number;
  speaking_consistency: number;
  filler_word_count: number;
  filler_words_breakdown: Record<string, number>;
  repeated_words: { word: string; count: number }[];
  overused_expressions: string[];
  english_usage_estimate_pct: number;
  non_english_segments_count: number;
  language_switching_detected: boolean;
  grammar_issues_count: number;
  grammar_issue_categories: Record<string, number>;
  detected_language?: string | null;
  sufficient_audio: boolean;
  insufficient_audio_reason?: string | null;
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  confidence?: number;
}

export interface FeedbackReport {
  id: string;
  session_id: string;
  conversation_id: string;
  conversation_title: string;
  topic: string;
  user_id: string;
  overall_score?: number | null;
  processing_status: string;
  metrics: CommunicationMetrics;
  scores: Record<string, number>;
  feedback?: AIFeedbackPayload | null;
  transcript: string;
  segments: TranscriptSegment[];
  detected_language?: string | null;
  ai_unavailable_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AnalysisStatus {
  session_id: string;
  job_status: string;
  stage: string;
  processing_status: string;
  attempts: number;
  error_message?: string | null;
  report_id?: string | null;
}

export interface ProgressOverview {
  range_days?: number | null;
  total_conversations: number;
  total_practice_minutes: number;
  total_speaking_minutes: number;
  average_score?: number | null;
  recent_score?: number | null;
  highest_score?: number | null;
  current_streak_days: number;
  longest_streak_days: number;
  weekly_conversations: number;
  weekly_goal_sessions: number;
  today_practice_minutes: number;
  daily_goal_minutes: number;
  daily_challenge: string;
  daily_challenge_completed: boolean;
}

export interface ProgressHistoryPoint {
  session_id: string;
  report_id: string;
  date: string;
  topic: string;
  overall_score: number;
  grammar_score: number;
  vocabulary_score: number;
  fluency_score: number;
  sentence_formation_score: number;
  practice_minutes: number;
  speaking_minutes: number;
  filler_word_count: number;
}

export interface CalendarDay {
  date: string;
  sessions_count: number;
  practice_minutes: number;
  average_score?: number | null;
}

export interface AchievementItem {
  type: string;
  title: string;
  description: string;
  unlocked: boolean;
  unlocked_at?: string | null;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: string;
  reference_id?: string | null;
  is_read: boolean;
  created_at: string;
}

export interface BlockedUserItem {
  blocked_user: UserPublicProfile;
  created_at: string;
}
