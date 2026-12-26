'use client';

import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';

interface ThemeContextValue {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const storageKey = 'admin-panel-theme';
const changeEventName = 'admin-panel-theme-change';

function getStoredTheme(): ThemePreference {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    // Use the system preference when browser storage is unavailable.
  }
  return 'system';
}

function getServerTheme(): ThemePreference {
  return 'system';
}

function subscribeToTheme(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(changeEventName, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(changeEventName, onChange);
  };
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useSyncExternalStore(subscribeToTheme, getStoredTheme, getServerTheme);

  useEffect(() => {
    const root = document.documentElement;
    const systemPreference = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && systemPreference.matches);
      root.classList.toggle('dark', dark);
      root.style.colorScheme = dark ? 'dark' : 'light';
    };
    apply();
    systemPreference.addEventListener('change', apply);
    return () => systemPreference.removeEventListener('change', apply);
  }, [theme]);

  const setTheme = (nextTheme: ThemePreference) => {
    try {
      localStorage.setItem(storageKey, nextTheme);
    } catch {
      // The current page still updates when browser storage is unavailable.
    }
    window.dispatchEvent(new Event(changeEventName));
  };

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

export function useThemePreference() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useThemePreference must be used inside ThemeProvider.');
  return context;
}
