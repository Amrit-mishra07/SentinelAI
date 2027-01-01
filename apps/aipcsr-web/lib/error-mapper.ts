import { isAxiosError } from 'axios';

function extractDetail(data: unknown): string | null {
  if (data && typeof data === 'object' && 'detail' in data) {
    const detail = (data as { detail: unknown }).detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) {
      return detail
        .map((item: unknown) => {
          if (item && typeof item === 'object' && 'msg' in item) return String(item.msg);
          return String(item);
        })
        .join('; ');
    }
  }
  return null;
}

function statusFallback(status: number): string {
  if (status === 401) return 'Please sign in again.';
  if (status === 403) return 'You do not have permission to perform this action.';
  if (status === 429) return 'Too many requests. Please wait and try again.';
  return `Request failed (${status}). Please try again.`;
}

export const mapApiError = (error: unknown): string => {
  if (isAxiosError(error)) {
    if (!error.response) return 'The server is unreachable. Check your connection and try again.';
    const detail = extractDetail(error.response.data);
    if (detail) return detail;
    return statusFallback(error.response.status);
  }
  return error instanceof Error ? error.message : 'An unexpected error occurred.';
};

export const mapApiErrorAsync = async (error: unknown): Promise<string> => {
  if (isAxiosError(error) && error.response && typeof Blob !== 'undefined' && error.response.data instanceof Blob) {
    try {
      const text = await error.response.data.text();
      const parsed: unknown = JSON.parse(text);
      const detail = extractDetail(parsed);
      if (detail) return detail;
    } catch {
      // Fall back to HTTP status message if blob body is not JSON.
    }
    return statusFallback(error.response.status);
  }
  return mapApiError(error);
};
