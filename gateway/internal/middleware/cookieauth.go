package middleware

import (
	"net/http"
	"net/url"
	"slices"
)

// Tên cookie phải khớp với identity-service (src/auth/auth-cookies.ts) — nơi đặt cookie khi đăng nhập/refresh.
const (
	accessTokenCookie  = "sn_access_token"
	refreshTokenCookie = "sn_refresh_token"
)

// CookieAuthProvider cho phép trình duyệt xác thực bằng cookie httpOnly thay vì lưu token trong localStorage.
//
//   - Nếu request không có header Authorization nhưng có cookie access token, chuyển cookie
//     thành "Authorization: Bearer <token>" để AuthMiddleware/OptionalAuth và service phía sau xử lý như cũ.
//   - Chống CSRF: request thay đổi dữ liệu (không phải GET/HEAD/OPTIONS) mang cookie xác thực
//     phải đến từ origin nằm trong whitelist CORS. Cookie đã đặt SameSite=Strict; bước này chặn thêm
//     trường hợp cùng site nhưng khác origin (VD: subdomain khác).
func CookieAuthProvider(allowedOrigins []string) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			access, _ := r.Cookie(accessTokenCookie)
			_, refreshErr := r.Cookie(refreshTokenCookie)
			hasAuthCookie := (access != nil && access.Value != "") || refreshErr == nil

			if hasAuthCookie && !isSafeMethod(r.Method) && !isTrustedOrigin(r, allowedOrigins) {
				if info := GetAuthInfo(r); info != nil {
					info.Reason = ReasonForbidden
				}
				http.Error(w, "Forbidden - Origin không được phép gửi request kèm cookie xác thực", http.StatusForbidden)
				return
			}

			if r.Header.Get("Authorization") == "" && access != nil && access.Value != "" {
				r.Header.Set("Authorization", "Bearer "+access.Value)
			}
			next.ServeHTTP(w, r)
		})
	}
}

func isSafeMethod(method string) bool {
	return method == http.MethodGet || method == http.MethodHead || method == http.MethodOptions
}

// isTrustedOrigin chấp nhận request không có Origin (client không phải trình duyệt),
// request cùng origin với gateway, hoặc origin nằm trong whitelist CORS.
func isTrustedOrigin(r *http.Request, allowedOrigins []string) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	if u, err := url.Parse(origin); err == nil && u.Host == r.Host {
		return true
	}
	return slices.Contains(allowedOrigins, "*") || slices.Contains(allowedOrigins, origin)
}
