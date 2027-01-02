const API_BASE = 'https://polutrymitra.onrender.com/api/v1';

let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly fields: Record<string, string>;

  constructor(options: {
    status: number;
    code: string;
    message: string;
    fields?: Record<string, string>;
  }) {
    super(options.message);
    this.name = 'ApiError';
    this.status = options.status;
    this.code = options.code;
    this.fields = options.fields ?? {};
  }
}

interface EnvelopeSuccess<T> {
  success: true;
  data: T;
  meta?: { requestId?: string };
}

interface EnvelopeError {
  success: false;
  error: {
    code: string;
    message: string;
    details?: { fields?: Record<string, string> } & Record<string, unknown>;
  };
}

async function parseEnvelope<T>(response: Response): Promise<T> {
  let body: EnvelopeSuccess<T> | EnvelopeError | null = null;
  try {
    body = (await response.json()) as EnvelopeSuccess<T> | EnvelopeError;
  } catch {
    throw new ApiError({
      status: response.status,
      code: 'NETWORK_ERROR',
      message: 'Unable to parse server response. Please check that the backend API is running.',
    });
  }

  if (!response.ok || !body || body.success === false) {
    const errorPayload = body && body.success === false ? body.error : undefined;
    throw new ApiError({
      status: response.status,
      code: errorPayload?.code ?? 'REQUEST_FAILED',
      message: errorPayload?.message ?? 'Request failed. Please try again.',
      fields: errorPayload?.details?.fields ?? {},
    });
  }

  return body.data;
}

async function trySilentRefresh(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        if (!res.ok) {
          setAccessToken(null);
          return null;
        }
        const data = await parseEnvelope<{ accessToken: string }>(res);
        setAccessToken(data.accessToken);
        return data.accessToken;
      } catch {
        setAccessToken(null);
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  skipAuthRefresh?: boolean;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { body, skipAuthRefresh, headers: customHeaders, ...rest } = options;

  const headers = new Headers(customHeaders);
  if (body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAccessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...rest,
      credentials: 'include',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError({
      status: 0,
      code: 'NETWORK_UNAVAILABLE',
      message: 'Cannot reach the server. Please check your connection and try again.',
    });
  }

  if (
    response.status === 401 &&
    !skipAuthRefresh &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/register') &&
    !path.startsWith('/auth/refresh')
  ) {
    const refreshedToken = await trySilentRefresh();
    if (refreshedToken) {
      headers.set('Authorization', `Bearer ${refreshedToken}`);
      const retryResponse = await fetch(`${API_BASE}${path}`, {
        ...rest,
        credentials: 'include',
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      return parseEnvelope<T>(retryResponse);
    }
  }

  return parseEnvelope<T>(response);
}
