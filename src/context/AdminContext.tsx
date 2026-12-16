import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { adminRequest, setAdminToken } from '../lib/adminApi.ts';
import type { AdminSession } from '../shared/types.ts';

interface AdminContextValue {
  admin: AdminSession['admin'] | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export function AdminProvider({ children }: { children: React.ReactNode }) {
  const [admin, setAdmin] = useState<AdminSession['admin'] | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await adminRequest<{ admin: AdminSession['admin'] }>('/api/admin/me');
      setAdmin(data.admin);
    } catch {
      setAdminToken(null);
      setAdmin(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await adminRequest<{ token: string; admin: AdminSession['admin'] }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAdminToken(data.token);
    setAdmin(data.admin);
  }, []);

  const logout = useCallback(async () => {
    try {
      await adminRequest('/api/admin/logout', { method: 'POST' });
    } finally {
      setAdminToken(null);
      setAdmin(null);
    }
  }, []);

  return (
    <AdminContext.Provider value={{ admin, loading, login, logout }}>{children}</AdminContext.Provider>
  );
}

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used inside AdminProvider');
  return ctx;
}
