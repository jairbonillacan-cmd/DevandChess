export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  if (options?.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    ...options,
    headers: {
      ...headers,
      ...(options?.headers as Record<string, string> | undefined),
    },
  });

  if (!res.ok) {
    let msg = `Error HTTP ${res.status}`;
    let code: string | undefined;
    try {
      const data = (await res.json()) as {
        error?: string | { code?: string; message?: string };
        message?: string;
      };
      if (typeof data.error === 'string') {
        msg = data.error;
      } else if (data.error && typeof data.error === 'object') {
        msg = data.error.message || msg;
        code = data.error.code;
      } else if (data.message) {
        msg = data.message;
      }
    } catch {
      // keep fallback
    }
    throw new ApiError(res.status, msg, code);
  }

  return (await res.json()) as T;
}

export const api = {
  get: <T>(url: string) => apiRequest<T>(url),
  post: <T>(url: string, body?: unknown) =>
    apiRequest<T>(url, {
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
    }),
  patch: <T>(url: string, body?: unknown) =>
    apiRequest<T>(url, {
      method: 'PATCH',
      body: JSON.stringify(body ?? {}),
    }),
  delete: <T>(url: string) => apiRequest<T>(url, { method: 'DELETE' }),
};
