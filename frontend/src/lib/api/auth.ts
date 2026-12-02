import { apiFetch, apiPost } from './client';
import type {
  AuthTokens,
  LoginRequest,
  RegisterRequest,
  ForgotPasswordRequest,
  ResetPasswordRequest,
  OtpRequest,
} from '@/types';

const postPublic = <T>(path: string, body: unknown) =>
  apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body), session: false });

export const authApi = {
  login: (data: LoginRequest) =>
    postPublic<AuthTokens>('/api/auth/login', data),

  register: (data: RegisterRequest) =>
    postPublic<{ message: string }>('/api/auth/register', data),

  verifyOtp: (data: OtpRequest) =>
    postPublic<{ message: string }>('/api/auth/verify-otp', data),

  resendOtp: (email: string) =>
    postPublic<{ message: string }>('/api/auth/resend-otp', { email }),

  forgotPassword: (data: ForgotPasswordRequest) =>
    postPublic<{ message: string }>('/api/auth/forgot-password', data),

  resetPassword: (data: ResetPasswordRequest) =>
    postPublic<{ message: string }>('/api/auth/reset-password', data),

  logout: () =>
    apiPost<{ message: string }>('/api/auth/logout', {}, true),

  refresh: (refreshToken: string) =>
    postPublic<AuthTokens>('/api/auth/refresh', { refreshToken }),
};
