import axios from 'axios';
import { mapApiError } from './error-mapper';

export class ApiClientError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export function safeGetStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSetStorage(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or privacy-mode restrictions.
  }
}

export function safeRemoveStorage(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage privacy-mode restrictions.
  }
}

function isLoginRequest(url?: string): boolean {
  if (!url) return false;
  const path = url.split(/[?#]/, 1)[0].replace(/\/+$/, '');
  return path === '/auth/login' || path.endsWith('/auth/login');
}

export const apiClient = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || '/api',
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = safeGetStorage('token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use((response) => response, (error: unknown) => {
  if (axios.isCancel(error)) {
    return Promise.reject(error);
  }
  if (axios.isAxiosError(error) && error.response?.status === 401 && typeof window !== 'undefined') {
    // A failed login must not expire an unrelated session or hide the login error.
    if (!isLoginRequest(error.config?.url)) {
      safeRemoveStorage('token');
      safeRemoveStorage('user');
      window.dispatchEvent(new Event('sentinelai:unauthorized'));
    }
  }
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  const data: unknown = axios.isAxiosError(error) ? error.response?.data : undefined;
  // Preserve Blob payloads so callers like PDF downloads can extract JSON error details.
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    return Promise.reject(error);
  }
  return Promise.reject(new ApiClientError(mapApiError(error), status));
});

export const api = {
  get: async <T>(url: string, signal?: AbortSignal): Promise<T> =>
    (await apiClient.get<T>(url, signal ? { signal } : undefined)).data,
};
