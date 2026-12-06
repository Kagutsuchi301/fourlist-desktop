import React, { createContext, useContext, useMemo } from 'react';
import { translations, type Lang } from './translations';

function get(obj: any, path: string): string | undefined {
  return path.split('.').reduce((acc, part) => (acc && acc[part] != null ? acc[part] : undefined), obj);
}

export function translate(lang: Lang, key: string, params?: Record<string, string | number>): string {
  const val = get(translations[lang], key) ?? get(translations.en, key) ?? key;
  if (!params) return String(val);
  return String(val).replace(/%\{(\w+)\}/g, (_, k) => (params[k] != null ? String(params[k]) : ''));
}

export type I18nContextValue = {
  lang: Lang;
  t: (key: string, params?: Record<string, string | number>) => string;
};

export const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  t: (k) => k,
});

export function useI18n() {
  return useContext(I18nContext);
}
