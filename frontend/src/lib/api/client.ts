import { API_BASE_URL, REFRESH_TOKEN_KEY, TOKEN_KEY } from '@/lib/constants';
import type { ApiError, AuthTokens } from '@/types';

const ERROR_MESSAGES: Record<string, string> = {
  'Content changed; reload before editing': 'Dữ liệu đã được người khác thay đổi. Hãy tải lại trước khi sửa.',
  'Schedule changed; reload before editing': 'Lịch đã thay đổi. Hãy tải lại trước khi sửa.',
  'Course code already exists': 'Mã môn học đã tồn tại.',
  'major code already exists': 'Mã ngành đã tồn tại.',
  'Course already belongs to this major': 'Môn học đã thuộc ngành này.',
  'Major course not found': 'Môn không còn trong ngành. Hãy tải lại dữ liệu.',
  'Topic cannot be its own parent': 'Chủ đề không thể là chủ đề cha của chính nó.',
  'One or more active topics do not exist': 'Có chủ đề không tồn tại hoặc đã ngừng hoạt động.',
  'Duplicate topic': 'Một chủ đề bị chọn hai lần.',
  'Canonical room already exists': 'Ngữ cảnh học thuật này đã có phòng thảo luận. Hãy sử dụng hoặc mở lại phòng đó.',
  'Cancel the pending schedule before changing status': 'Hãy hủy lịch đang chờ trước khi đổi trạng thái.',
  'Closure deadline has passed': 'Đã tới hạn ngừng hoạt động. Hãy tải lại dữ liệu.',
  'Invalid room status transition': 'Không thể chuyển sang trạng thái này.',
  'Admin role required': 'Chỉ quản trị viên được thực hiện thao tác này.',

  'Email already registered': 'Email này đã được đăng ký.',
  'User not found': 'Không tìm thấy tài khoản.',
  'Account already verified': 'Tài khoản đã được xác minh.',
  'Username already taken': 'Tên đăng nhập đã được sử dụng.',
  'Invalid or expired OTP': 'Mã xác minh không hợp lệ hoặc đã hết hạn.',
  'Invalid credentials': 'Tên đăng nhập, email hoặc mật khẩu không đúng.',
  'Account not verified': 'Bạn cần xác minh email trước khi đăng nhập.',
  'Invalid or expired refresh token': 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  'Authentication required': 'Vui lòng đăng nhập để tiếp tục.',
  'Admin or moderator role required': 'Chỉ quản trị viên hoặc kiểm duyệt viên có quyền thực hiện.',
  'Post awaits approval': 'Bài viết đang chờ duyệt.',
  'At least one tag is required in major and course rooms': 'Bài viết trong phòng ngành học/môn học cần ít nhất một tag.',
  'You cannot post in this room': 'Bạn không có quyền tạo bài viết trong phòng thảo luận này.',
  'Room is not accepting new posts': 'Phòng thảo luận này hiện không nhận bài viết mới.',
  'Content changed; reload before reviewing': 'Bài viết đã thay đổi. Vui lòng tải lại trước khi duyệt.',
};

function displayError(message: string): string {
  const notice = /^Room closure requires at least ([\d.]+) hours notice$/.exec(message);
  if (notice) return `Thời điểm ngừng hoạt động cần cách hiện tại ít nhất ${notice[1]} giờ.`;
  return ERROR_MESSAGES[message] ?? message;
}

// --------------------------------------------------------------------------
// Custom error class for API failures
// --------------------------------------------------------------------------
export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: ApiError,
  ) {
    super(
      Array.isArray(body.message)
        ? body.message.map(displayError).join(', ')
        : displayError(body.message),
    );
    this.name = 'ApiRequestError';
  }
}

// --------------------------------------------------------------------------
// Token management (in-memory + localStorage mirror for client components)
// --------------------------------------------------------------------------
let _accessToken: string | null = null;
let sessionVersion = 0;
const sessionExpiredListeners = new Set<() => void>();

export function getSessionVersion(): number {
  return sessionVersion;
}

export function onSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);
  return () => { sessionExpiredListeners.delete(listener); };
}

export function expireSession() {
  clearTokens();
  sessionExpiredListeners.forEach((listener) => listener());
}

function setAccessToken(token: string | null): void {
  _accessToken = token;
  if (typeof window !== 'undefined') {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  }
}

export function getAccessToken(): string | null {
  if (_accessToken) return _accessToken;
  if (typeof window !== 'undefined') {
    _accessToken = localStorage.getItem(TOKEN_KEY);
  }
  return _accessToken;
}

function setRefreshToken(token: string | null): void {
  if (typeof window !== 'undefined') {
    if (token) localStorage.setItem(REFRESH_TOKEN_KEY, token);
    else localStorage.removeItem(REFRESH_TOKEN_KEY);
  }
}

export function getRefreshToken(): string | null {
  if (typeof window !== 'undefined') {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  }
  return null;
}

export function clearTokens(): void {
  sessionVersion++;
  setAccessToken(null);
  setRefreshToken(null);
}

export function setSessionTokens(tokens: AuthTokens): void {
  sessionVersion++;
  setAccessToken(tokens.accessToken);
  setRefreshToken(tokens.refreshToken);
}

// --------------------------------------------------------------------------
// Refresh token flow — called automatically on 401
// --------------------------------------------------------------------------
let refresh: { version: number; promise: Promise<string | null> } | undefined;

async function requestRefresh(version: number): Promise<string | null> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    expireSession();
    return null;
  }

  const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
    signal: AbortSignal.timeout(10000),
  });

  if (version !== sessionVersion || getRefreshToken() !== refreshToken) return null;
  if (res.status === 401 || res.status === 403) {
    expireSession();
    return null;
  }
  if (!res.ok) throw await responseError(res);

  const data = (await res.json()) as AuthTokens;
  if (version !== sessionVersion || getRefreshToken() !== refreshToken) return null;
  setAccessToken(data.accessToken);
  setRefreshToken(data.refreshToken);
  return data.accessToken;
}

function refreshAccessToken(version: number): Promise<string | null> {
  if (refresh?.version === version) return refresh.promise;
  const promise = requestRefresh(version).finally(() => {
    if (refresh?.promise === promise) refresh = undefined;
  });
  refresh = { version, promise };
  return promise;
}

async function responseError(response: Response): Promise<ApiRequestError> {
  const body = await response.json().catch(() => null) as Partial<ApiError> | null;
  return new ApiRequestError(response.status, {
    ...body,
    statusCode: body?.statusCode ?? response.status,
    message: body?.message ?? (response.statusText || `HTTP ${response.status}`),
  });
}

// --------------------------------------------------------------------------
// Core fetch wrapper
// --------------------------------------------------------------------------
export async function apiFetch<T>(
  path: string,
  options: RequestInit & { auth?: boolean; session?: boolean } = {},
): Promise<T> {
  const { auth = false, session = true, ...fetchOptions } = options;
  const version = sessionVersion;
  const token = session ? getAccessToken() : null;

  const headers = new Headers(fetchOptions.headers as HeadersInit);
  if (!headers.has('Content-Type') && !(fetchOptions.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const send = () => fetch(`${API_BASE_URL}${path}`, { ...fetchOptions, headers });
  let response = await send();

  if (response.status === 401 && session && version === sessionVersion && (token || (auth && getRefreshToken()))) {
    fetchOptions.signal?.throwIfAborted();
    const currentToken = getAccessToken();
    const newToken = currentToken && currentToken !== token ? currentToken : await refreshAccessToken(version);
    if (!newToken || version !== sessionVersion) {
      throw new ApiRequestError(401, { statusCode: 401, message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' });
    }
    headers.set('Authorization', `Bearer ${newToken}`);
    response = await send();
  }

  if (!response.ok) throw await responseError(response);

  // Handle 204 No Content
  if (response.status === 204) return undefined as T;

  // Một số endpoint (vd. DELETE major-courses) trả 200 với body rỗng.
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

// --------------------------------------------------------------------------
// Convenience helpers
// --------------------------------------------------------------------------
export const apiGet = <T>(path: string, auth = false, signal?: AbortSignal) =>
  apiFetch<T>(path, { method: 'GET', auth, signal });

export const apiPost = <T>(path: string, body: unknown, auth = false) =>
  apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body), auth });

export const apiPatch = <T>(path: string, body: unknown, auth = true) =>
  apiFetch<T>(path, { method: 'PATCH', body: JSON.stringify(body), auth });

export const apiPut = <T>(path: string, body: unknown, auth = true) =>
  apiFetch<T>(path, { method: 'PUT', body: JSON.stringify(body), auth });

export const apiDelete = <T>(path: string, auth = true) =>
  apiFetch<T>(path, { method: 'DELETE', auth });
