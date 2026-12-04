// Thin fetch wrapper: JSON in/out, bearer token, consistent errors.
const API_BASE = (import.meta.env?.VITE_API_URL || '/api').replace(/\/$/, '');
const API_ORIGIN = API_BASE.startsWith('http') ? new URL(API_BASE).origin : '';
const TOKEN_KEY = 'es_token';
const REQUEST_TIMEOUT_MS = 20000;

function browserStorage() {
  try { return typeof window === 'undefined' ? null : window.localStorage; }
  catch { return null; }
}

let token = browserStorage()?.getItem(TOKEN_KEY) || '';
const unauthorizedListeners = new Set();

export const tokenStore = {
  get: () => token,
  set(value) {
    token = value;
    try { browserStorage()?.setItem(TOKEN_KEY, value); } catch { /* Storage can be disabled by browser policy. */ }
  },
  clear() {
    token = '';
    try { browserStorage()?.removeItem(TOKEN_KEY); } catch { /* The in-memory token is still cleared. */ }
  },
};

export const onUnauthorized = (listener) => {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
};

export class ApiError extends Error {
  constructor(message, status = 0, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

/** Uploaded images are stored as "/uploads/x.png"; make them absolute when the API is on another origin. */
export const assetUrl = (path) => (path && path.startsWith('/uploads/') ? API_ORIGIN + path : path || '');

async function request(path, { method = 'GET', body, params, blob = false, signal, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const query = params
    ? Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false)
    : [];
  const qs = query.length ? `?${new URLSearchParams(query.map(([k, v]) => [k, String(v)]))}` : '';
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';

  const controller = new AbortController();
  let timedOut = false;
  const timeout = Number.isFinite(timeoutMs) && timeoutMs > 0
    ? setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs)
    : null;
  const abortFromCaller = () => controller.abort(signal?.reason);
  if (signal?.aborted) abortFromCaller();
  else signal?.addEventListener('abort', abortFromCaller, { once: true });

  let response;
  try {
    response = await fetch(`${API_BASE}${path}${qs}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timedOut) throw new ApiError('The server took too long to respond. Please try again.', 408);
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  } finally {
    if (timeout) clearTimeout(timeout);
    signal?.removeEventListener('abort', abortFromCaller);
  }

  if (response.ok && blob) return response.blob();

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && token) {
      tokenStore.clear();
      unauthorizedListeners.forEach((listener) => listener());
    }
    throw new ApiError(data.error || `Request failed (${response.status})`, response.status, data.details || null);
  }
  return data;
}

export const api = {
  get: (path, params, options = {}) => request(path, { ...options, params }),
  post: (path, body = {}, options = {}) => request(path, { ...options, method: 'POST', body }),
  put: (path, body = {}, options = {}) => request(path, { ...options, method: 'PUT', body }),
  delete: (path, options = {}) => request(path, { ...options, method: 'DELETE' }),
  upload: (path, file, options = {}) => {
    const form = new FormData();
    form.append('file', file);
    return request(path, { ...options, method: 'POST', body: form });
  },
  blob: (path, params, options = {}) => request(path, { ...options, params, blob: true }),
};
