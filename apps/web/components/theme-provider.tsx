'use client';

import { createContext, useContext, useEffect, useState } from 'react';

export type ThemeName = 'obsidian-ledger' | 'ivory-instrument';

const ThemeContext = createContext<{ theme: ThemeName; setTheme: (t: ThemeName) => void }>({
  theme: 'obsidian-ledger',
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<ThemeName>('obsidian-ledger');

  useEffect(() => {
    const stored = window.localStorage.getItem('pw-theme') as ThemeName | null;
    if (stored === 'obsidian-ledger' || stored === 'ivory-instrument') setTheme(stored);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('pw-theme', theme);
  }, [theme]);

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
