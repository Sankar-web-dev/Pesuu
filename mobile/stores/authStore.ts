import { create } from 'zustand';
import {
  cacheUserProfile,
  clearAccountCachedData,
  getCachedUserProfile,
  getSetting,
  setSetting,
} from '@/database/sqlite';
import {
  clearAuthTokens,
  getAccessToken,
  getStoredUserId,
  saveAuthTokens,
} from '@/services/secureStorage';
import { AuthResponse, UserSelf } from '@/types/api';

interface AuthState {
  user: UserSelf | null;
  isAuthenticated: boolean;
  isInitialized: boolean;
  onboardingCompleted: boolean;
  initialize: () => Promise<void>;
  setAuthSession: (auth: AuthResponse) => Promise<void>;
  updateUser: (user: UserSelf) => Promise<void>;
  completeOnboarding: () => Promise<void>;
  clearSession: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isAuthenticated: false,
  isInitialized: false,
  onboardingCompleted: false,

  initialize: async () => {
    try {
      const [token, storedUserId, onboarded] = await Promise.all([
        getAccessToken(),
        getStoredUserId(),
        getSetting('onboarding_completed'),
      ]);

      let cachedUser: UserSelf | null = null;
      if (token) {
        cachedUser = await getCachedUserProfile(storedUserId ?? undefined);
      }

      set({
        user: cachedUser,
        isAuthenticated: Boolean(token && cachedUser),
        onboardingCompleted: onboarded === 'true',
        isInitialized: true,
      });
    } catch {
      set({
        user: null,
        isAuthenticated: false,
        isInitialized: true,
      });
    }
  },

  setAuthSession: async (auth: AuthResponse) => {
    const previousUserId = await getStoredUserId();
    if (previousUserId && previousUserId !== auth.user.id) {
      await clearAccountCachedData();
    }
    await saveAuthTokens(auth.access_token, auth.refresh_token, auth.user.id);
    await cacheUserProfile(auth.user);
    set({ user: auth.user, isAuthenticated: true });
  },

  updateUser: async (user: UserSelf) => {
    await cacheUserProfile(user);
    set({ user });
  },

  completeOnboarding: async () => {
    await setSetting('onboarding_completed', 'true');
    set({ onboardingCompleted: true });
  },

  clearSession: async () => {
    await clearAuthTokens();
    await clearAccountCachedData();
    set({ user: null, isAuthenticated: false });
  },
}));
