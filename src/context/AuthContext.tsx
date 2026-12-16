import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import type { AuthSession, Language } from '../shared/types.ts';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';

interface AuthContextValue {
  session: AuthSession | null;
  loading: boolean;
  lang: Language;
  setLang: (lang: Language) => void;
  isOnline: boolean;
  refreshSession: () => Promise<void>;
  setSessionWithToken: (token: string, session: AuthSession) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [lang, setLangState] = useState<Language>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('td_lang') : null;
    return saved === 'ar' ? 'ar' : 'fr';
  });
  const isOnline = useOnlineStatus();

  const applyHtmlDirection = useCallback((nextLang: Language) => {
    document.documentElement.lang = nextLang;
    document.documentElement.dir = nextLang === 'ar' ? 'rtl' : 'ltr';
  }, []);

  const setLang = useCallback(
    (nextLang: Language) => {
      setLangState(nextLang);
      window.localStorage.setItem('td_lang', nextLang);
      applyHtmlDirection(nextLang);
    },
    [applyHtmlDirection]
  );

  useEffect(() => {
    applyHtmlDirection(lang);
  }, [lang, applyHtmlDirection]);

  const applySessionLanguage = useCallback(
    (next: AuthSession) => {
      if (next.shop?.default_language && !window.localStorage.getItem('td_lang')) {
        setLang(next.shop.default_language);
      }
    },
    [setLang]
  );

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiRequest<{ session: AuthSession }>('/api/auth/me');
      setSession(data.session);
      applySessionLanguage(data.session);
    } catch {
      setSession(null);
    } finally {
      setLoading(false);
    }
  }, [applySessionLanguage]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const setSessionWithToken = useCallback(
    (token: string, nextSession: AuthSession) => {
      setAuthToken(token);
      setSession(nextSession);
      applySessionLanguage(nextSession);
      setLoading(false);
    },
    [applySessionLanguage]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } finally {
      setAuthToken(null);
      setSession(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        loading,
        lang,
        setLang,
        isOnline,
        refreshSession,
        setSessionWithToken,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
