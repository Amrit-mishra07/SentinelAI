import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { User } from '../types';
import { safeGetStorage, safeRemoveStorage } from '../lib/api-client';

function isTokenExpired(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload: unknown = JSON.parse(atob(base64));
    if (payload && typeof payload === 'object' && 'exp' in payload && typeof (payload as { exp: unknown }).exp === 'number') {
      return Date.now() >= (payload as { exp: number }).exp * 1000;
    }
  } catch {
    return false;
  }
  return false;
}

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  const logout = useCallback(() => {
    safeRemoveStorage('token');
    safeRemoveStorage('user');
    setToken(null);
    setUser(null);
    window.dispatchEvent(new Event('sentinelai:auth-changed'));
    router.replace('/login');
  }, [router]);

  useEffect(() => {
    const checkAuth = () => {
      let storedToken = safeGetStorage('token');
      if (storedToken && isTokenExpired(storedToken)) {
        safeRemoveStorage('token');
        safeRemoveStorage('user');
        storedToken = null;
      }
      let storedUser: User | null = null;
      try {
        const value: unknown = JSON.parse(safeGetStorage('user') || 'null');
        if (value && typeof value === 'object' && 'id' in value && 'email' in value && typeof value.id === 'string' && typeof value.email === 'string') {
          storedUser = { id: value.id, email: value.email };
        }
      } catch {
        safeRemoveStorage('user');
      }
      setToken(storedToken);
      setUser(storedToken ? storedUser : null);
      setLoading(false);
    };
    const handleUnauthorized = () => {
      setToken(null);
      setUser(null);
      router.replace('/login');
    };
    checkAuth();
    window.addEventListener('sentinelai:unauthorized', handleUnauthorized);
    window.addEventListener('sentinelai:auth-changed', checkAuth);
    window.addEventListener('storage', checkAuth);
    return () => {
      window.removeEventListener('sentinelai:unauthorized', handleUnauthorized);
      window.removeEventListener('sentinelai:auth-changed', checkAuth);
      window.removeEventListener('storage', checkAuth);
    };
  }, [router]);
  return { user, token, logout, loading };
}
