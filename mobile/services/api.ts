import {
  AcceptResponse,
  AchievementItem,
  AnalysisStatus,
  AuthResponse,
  BlockedUserItem,
  CalendarDay,
  CallSession,
  ConsentStatus,
  Conversation,
  ConversationListResponse,
  FeedbackReport,
  IceConfigResponse,
  JoinResponse,
  NotificationItem,
  ProgressHistoryPoint,
  ProgressOverview,
  UserSelf,
  UserStats,
} from '@/types/api';
import {
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  saveAuthTokens,
} from '@/services/secureStorage';
import { useAuthStore } from '@/stores/authStore';

export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000'
).replace(/\/+$/, '');

export const WS_BASE_URL = (
  process.env.EXPO_PUBLIC_WS_URL ||
  API_BASE_URL.replace(/^http/, 'ws')
).replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const refreshToken = await getRefreshToken();
      if (!refreshToken) return null;
      const resp = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!resp.ok) {
        await clearAuthTokens();
        await useAuthStore.getState().clearSession();
        return null;
      }
      const data = (await resp.json()) as AuthResponse;
      await saveAuthTokens(data.access_token, data.refresh_token, data.user.id);
      await useAuthStore.getState().updateUser(data.user);
      return data.access_token;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

async function request<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {}
): Promise<T> {
  const { skipAuth, headers, ...rest } = options;
  const reqHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string> | undefined),
  };

  if (!skipAuth) {
    const token = await getAccessToken();
    if (token) {
      reqHeaders.Authorization = `Bearer ${token}`;
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers: reqHeaders,
    });
  } catch {
    throw new ApiError('Unable to reach server. Please check your internet connection.', 0, 'network_error');
  }

  if (response.status === 401 && !skipAuth) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      reqHeaders.Authorization = `Bearer ${newToken}`;
      response = await fetch(`${API_BASE_URL}${path}`, {
        ...rest,
        headers: reqHeaders,
      });
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let body: any = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const msg =
      body?.error?.message ||
      (typeof body?.detail === 'string' ? body.detail : null) ||
      body?.detail?.[0]?.msg ||
      `Request failed (${response.status})`;
    throw new ApiError(msg, response.status, body?.error?.code);
  }

  return body as T;
}

export const api = {
  // Auth
  register: (payload: {
    full_name: string;
    username: string;
    email: string;
    password: string;
    confirm_password: string;
  }) => request<AuthResponse>('/api/auth/register', { method: 'POST', body: JSON.stringify(payload), skipAuth: true }),

  login: (payload: { email_or_username: string; password: string }) =>
    request<AuthResponse>('/api/auth/login', { method: 'POST', body: JSON.stringify(payload), skipAuth: true }),

  logout: (refresh_token?: string | null) =>
    request<void>('/api/auth/logout', { method: 'POST', body: JSON.stringify({ refresh_token }) }),

  getMe: () => request<UserSelf>('/api/users/me'),

  updateMe: (payload: Partial<{
    full_name: string;
    username: string;
    avatar_url: string;
    proficiency_level: string;
    native_language: string;
    communication_goals: string[];
    preferred_topics: string[];
    timezone: string;
    daily_goal_minutes: number;
    weekly_goal_sessions: number;
    daily_reminder_enabled: boolean;
    daily_reminder_time: string;
  }>) => request<UserSelf>('/api/users/me', { method: 'PATCH', body: JSON.stringify(payload) }),

  deleteMe: () => request<void>('/api/users/me', { method: 'DELETE' }),

  getMyStatistics: () => request<UserStats>('/api/users/me/statistics'),

  exportMyData: () => request<Record<string, unknown>>('/api/users/me/export'),

  // Conversations
  createConversation: (payload: {
    title: string;
    description?: string;
    topic: string;
    preferred_level: string;
    scheduled_at: string;
    duration_seconds: number;
  }) => request<Conversation>('/api/conversations', { method: 'POST', body: JSON.stringify(payload) }),

  exploreConversations: (params: {
    date_filter?: string;
    level?: string;
    topic?: string;
    page?: number;
  }) => {
    const q = new URLSearchParams();
    if (params.date_filter) q.set('date_filter', params.date_filter);
    if (params.level) q.set('level', params.level);
    if (params.topic) q.set('topic', params.topic);
    if (params.page) q.set('page', String(params.page));
    const qs = q.toString();
    return request<ConversationListResponse>(`/api/conversations${qs ? `?${qs}` : ''}`);
  },

  getUpcomingConversations: () => request<Conversation[]>('/api/conversations/upcoming'),

  getHistoryConversations: (page = 1) =>
    request<ConversationListResponse>(`/api/conversations/history?page=${page}`),

  getConversation: (id: string) => request<Conversation>(`/api/conversations/${id}`),

  updateConversation: (
    id: string,
    payload: Partial<{
      title: string;
      description: string;
      topic: string;
      preferred_level: string;
      scheduled_at: string;
      duration_seconds: number;
    }>
  ) => request<Conversation>(`/api/conversations/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  acceptConversation: (id: string) =>
    request<AcceptResponse>(`/api/conversations/${id}/accept`, { method: 'POST' }),

  cancelConversation: (id: string) =>
    request<Conversation>(`/api/conversations/${id}/cancel`, { method: 'POST' }),

  joinConversation: (id: string) =>
    request<JoinResponse>(`/api/conversations/${id}/join`, { method: 'POST' }),

  // Sessions
  getSession: (id: string) => request<CallSession>(`/api/sessions/${id}`),

  getSessionStatus: (id: string) => request<CallSession>(`/api/sessions/${id}/status`),

  getIceConfig: (id: string) => request<IceConfigResponse>(`/api/sessions/${id}/ice-config`),

  submitConsent: (id: string, accepted = true) =>
    request<ConsentStatus>(`/api/sessions/${id}/consent`, {
      method: 'POST',
      body: JSON.stringify({ consent_version: '1.0', accepted }),
    }),

  withdrawConsent: (id: string) =>
    request<ConsentStatus>(`/api/sessions/${id}/withdraw-consent`, { method: 'POST' }),

  endSession: (id: string, reason = 'user_ended') =>
    request<{ session_id: string; status: string; duration_seconds: number }>(
      `/api/sessions/${id}/end`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),

  // Feedback & Analysis
  listFeedback: (page = 1) =>
    request<{ items: FeedbackReport[]; total: number; page: number; page_size: number }>(
      `/api/feedback?page=${page}`
    ),

  getFeedbackById: (id: string) => request<FeedbackReport>(`/api/feedback/${id}`),

  getSessionFeedback: (sessionId: string) =>
    request<FeedbackReport>(`/api/sessions/${sessionId}/feedback`),

  getAnalysisStatus: (sessionId: string) =>
    request<AnalysisStatus>(`/api/sessions/${sessionId}/analysis-status`),

  // Progress & Achievements
  getProgressOverview: (rangeDays?: number) =>
    request<ProgressOverview>(
      `/api/progress/overview${rangeDays ? `?range_days=${rangeDays}` : ''}`
    ),

  getProgressHistory: (rangeDays?: number) =>
    request<{ items: ProgressHistoryPoint[] }>(
      `/api/progress/history${rangeDays ? `?range_days=${rangeDays}` : ''}`
    ),

  getPracticeCalendar: (year: number, month: number) =>
    request<{ year: number; month: number; days: CalendarDay[] }>(
      `/api/progress/calendar?year=${year}&month=${month}`
    ),

  getAchievements: () =>
    request<{ items: AchievementItem[]; unlocked_count: number; total_count: number }>(
      '/api/progress/achievements'
    ),

  // Notifications & Devices
  getNotifications: () =>
    request<{ items: NotificationItem[]; unread_count: number; total: number }>('/api/notifications'),

  markNotificationRead: (id: string) =>
    request<NotificationItem>(`/api/notifications/${id}/read`, { method: 'PATCH' }),

  markAllNotificationsRead: () =>
    request<void>('/api/notifications/read-all', { method: 'POST' }),

  registerDevice: (expo_push_token: string, platform: 'android' | 'ios') =>
    request('/api/devices/register', {
      method: 'POST',
      body: JSON.stringify({ expo_push_token, platform }),
    }),

  // Safety
  blockUser: (userId: string) =>
    request<BlockedUserItem>(`/api/users/${userId}/block`, { method: 'POST' }),

  unblockUser: (userId: string) =>
    request<void>(`/api/users/${userId}/block`, { method: 'DELETE' }),

  getBlockedUsers: () => request<{ items: BlockedUserItem[] }>('/api/users/blocked'),

  reportUser: (payload: {
    reported_user_id: string;
    session_id?: string;
    reason: string;
    description?: string;
  }) => request('/api/reports', { method: 'POST', body: JSON.stringify(payload) }),
};
