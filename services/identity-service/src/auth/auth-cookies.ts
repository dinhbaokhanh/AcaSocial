import type { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';
import { parseTtl } from '../common/parse-ttl.util';

// Tên cookie phải khớp với gateway (middleware/cookieauth.go) — gateway đọc access token từ đây.
export const ACCESS_COOKIE = 'sn_access_token';
export const REFRESH_COOKIE = 'sn_refresh_token';

// Đường dẫn phía trình duyệt (qua gateway): refresh token chỉ được gửi kèm các endpoint /api/auth/*.
const REFRESH_COOKIE_PATH = '/api/auth';

/**
 * Cookie httpOnly để JavaScript phía client (kể cả mã XSS) không đọc được token.
 * SameSite=Strict chặn trình duyệt gửi cookie trong request khởi tạo từ site khác (CSRF).
 */
function baseOptions(config: ConfigService): CookieOptions {
  return {
    httpOnly: true,
    secure: config.get<string>('AUTH_COOKIE_SECURE') !== 'false',
    sameSite: 'strict',
    domain: config.get<string>('AUTH_COOKIE_DOMAIN') || undefined,
  };
}

export function setAuthCookies(
  res: Response,
  config: ConfigService,
  tokens: { accessToken: string; refreshToken: string },
) {
  // Cả hai cookie sống bằng refresh token: access token hết hạn vẫn được gửi lên để gateway
  // trả 401 và client tự refresh, thay vì bị coi là khách ẩn danh ở các route auth tùy chọn.
  const maxAge = parseTtl(config.get<string>('JWT_REFRESH_EXPIRES_IN')) * 1000;
  res.cookie(ACCESS_COOKIE, tokens.accessToken, { ...baseOptions(config), path: '/', maxAge });
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, { ...baseOptions(config), path: REFRESH_COOKIE_PATH, maxAge });
}

export function clearAuthCookies(res: Response, config: ConfigService) {
  res.clearCookie(ACCESS_COOKIE, { ...baseOptions(config), path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...baseOptions(config), path: REFRESH_COOKIE_PATH });
}

export function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}
