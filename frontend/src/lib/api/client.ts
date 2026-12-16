import { API_BASE_URL } from '@/lib/constants';
import type { ApiError } from '@/types';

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
// Session management — token nằm trong cookie httpOnly do identity-service đặt,
// JavaScript không đọc được nên chỉ theo dõi phiên bản phiên để bỏ kết quả refresh cũ.
// --------------------------------------------------------------------------
let sessionVersion = 0;
const sessionExpiredListeners = new Set<() => void>();

// Xóa token do bản cũ lưu trong localStorage.
if (typeof window !== 'undefined') {
  try {
    localStorage.removeItem('sn_access_token');
    localStorage.removeItem('sn_refresh_token');
  } catch { /* Storage may be unavailable. */ }
}

export function getSessionVersion(): number {
  return sessionVersion;
}

export function onSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);
  return () => { sessionExpiredListeners.delete(listener); };
}

export function expireSession() {
  clearSession();
  sessionExpiredListeners.forEach((listener) => listener());
}

export function clearSession(): void {
  sessionVersion++;
}

export function startSession(): void {
  sessionVersion++;
}

// --------------------------------------------------------------------------
// Refresh token flow — called automatically on 401
// --------------------------------------------------------------------------
let refresh: { version: number; promise: Promise<boolean> } | undefined;

async function requestRefresh(version: number): Promise<boolean> {
  const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
    signal: AbortSignal.timeout(10000),
  });

  if (version !== sessionVersion) return false;
  if (res.status === 401 || res.status === 403) {
    expireSession();
    return false;
  }
  if (!res.ok) throw await responseError(res);
  return true;
}

function refreshSession(version: number): Promise<boolean> {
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
  options: RequestInit & {
    /** @deprecated Không còn tác dụng: client không đọc được cookie httpOnly để biết có đang đăng nhập,
     * nên mọi request có `session` đều tự refresh khi gặp 401. */
    auth?: boolean;
    session?: boolean;
  } = {},
): Promise<T> {
  const { session = true, ...fetchOptions } = options;
  delete fetchOptions.auth;
  const version = sessionVersion;

  const headers = new Headers(fetchOptions.headers as HeadersInit);
  if (!headers.has('Content-Type') && !(fetchOptions.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  // Luôn gửi kèm cookie: login cũng cần `include` để trình duyệt lưu Set-Cookie từ gateway khác origin.
  const send = () => fetch(`${API_BASE_URL}${path}`, { ...fetchOptions, headers, credentials: 'include' });
  let response = await send();

  if (response.status === 401 && session && version === sessionVersion) {
    fetchOptions.signal?.throwIfAborted();
    const refreshed = await refreshSession(version);
    if (!refreshed || version !== sessionVersion) {
      throw new ApiRequestError(401, { statusCode: 401, message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' });
    }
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
