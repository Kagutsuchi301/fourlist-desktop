import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { AppLanguage, ThemeSettings } from '@shared/types';
import { defaultThemeSettings, loadLanguage, loadThemeSettings, saveLanguage, saveThemeSettings } from '@/lib/storage';
import { I18nContext, translate } from '@/i18n';

type SettingsContextValue = {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  theme: ThemeSettings;
  setTheme: (t: ThemeSettings) => void;
  updateTheme: (partial: Partial<ThemeSettings>) => void;
  ready: boolean;
};

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>('en');
  const [theme, setThemeState] = useState<ThemeSettings>(defaultThemeSettings);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      const [lang, th] = await Promise.all([loadLanguage(), loadThemeSettings()]);
      setLanguageState(lang);
      setThemeState(th);
      setReady(true);
    })();
  }, []);

  const setLanguage = (lang: AppLanguage) => {
    setLanguageState(lang);
    void saveLanguage(lang);
  };

  const setTheme = (t: ThemeSettings) => {
    setThemeState(t);
    void saveThemeSettings(t);
  };

  const updateTheme = (partial: Partial<ThemeSettings>) => {
    setThemeState((prev) => {
      const next = { ...prev, ...partial };
      void saveThemeSettings(next);
      return next;
    });
  };

  const i18nValue = useMemo(
    () => ({
      lang: language,
      t: (key: string, params?: Record<string, string | number>) => translate(language, key, params),
    }),
    [language]
  );

  const value = useMemo(
    () => ({ language, setLanguage, theme, setTheme, updateTheme, ready }),
    [language, theme, ready]
  );

  return (
    <SettingsContext.Provider value={value}>
      <I18nContext.Provider value={i18nValue}>{children}</I18nContext.Provider>
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}
