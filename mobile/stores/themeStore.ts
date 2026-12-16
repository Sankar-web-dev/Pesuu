import { create } from 'zustand';
import { getSetting, setSetting } from '@/database/sqlite';

export type ThemeMode = 'light' | 'dark' | 'system';

interface ThemeState {
  mode: ThemeMode;
  loaded: boolean;
  loadTheme: () => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
}

export const useThemeStore = create<ThemeState>((set) => ({
  mode: 'system',
  loaded: false,
  loadTheme: async () => {
    try {
      const saved = await getSetting('theme_mode');
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        set({ mode: saved, loaded: true });
      } else {
        set({ loaded: true });
      }
    } catch {
      set({ loaded: true });
    }
  },
  setThemeMode: async (mode) => {
    set({ mode });
    await setSetting('theme_mode', mode);
  },
}));
