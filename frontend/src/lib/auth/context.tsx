'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { authApi } from '@/lib/api/auth'
import { usersApi } from '@/lib/api/users'
import {
  ApiRequestError,
  setSessionTokens,
  clearTokens,
  getAccessToken,
  getRefreshToken,
  onSessionExpired,
} from '@/lib/api/client'
import type { User, LoginRequest, RegisterRequest } from '@/types'

// --------------------------------------------------------------------------
// Context shape
// --------------------------------------------------------------------------
interface AuthContextValue {
  user: User | null
  isLoading: boolean
  isAuthenticated: boolean
  login: (data: LoginRequest) => Promise<void>
  register: (data: RegisterRequest) => Promise<void>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

// --------------------------------------------------------------------------
// Provider
// --------------------------------------------------------------------------
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const operation = useRef(0)

  useEffect(() => onSessionExpired(() => {
    operation.current++
    setUser(null)
    setIsLoading(false)
  }), [])

  // On mount, restore session from localStorage
  useEffect(() => {
    let active = true
    const current = operation.current
    const restoreSession = async () => {
      try {
        if (!getAccessToken() && !getRefreshToken()) return
        const me = await usersApi.getMe()
        if (active && operation.current === current) setUser(me)
      } catch (error) {
        if (active && operation.current === current && error instanceof ApiRequestError && error.status === 401) {
          clearTokens()
        }
      } finally {
        if (active && operation.current === current) setIsLoading(false)
      }
    }

    void restoreSession()
    return () => { active = false }
  }, [])

  const login = useCallback(async (data: LoginRequest) => {
    const current = ++operation.current
    try {
      const tokens = await authApi.login(data)
      if (operation.current !== current) return
      setSessionTokens(tokens)
      const me = await usersApi.getMe()
      if (operation.current === current) setUser(me)
    } finally {
      if (operation.current === current) setIsLoading(false)
    }
  }, [])

  const register = useCallback(async (data: RegisterRequest) => {
    await authApi.register(data)
    // Registration does not auto-login; user must verify OTP first
  }, [])

  const logout = useCallback(async () => {
    const current = ++operation.current
    try {
      await authApi.logout()
    } catch {
      // Best-effort — clear tokens regardless
    } finally {
      if (operation.current === current) {
        clearTokens()
        setUser(null)
        setIsLoading(false)
      }
    }
  }, [])

  const refreshUser = useCallback(async () => {
    const current = operation.current
    const me = await usersApi.getMe()
    if (operation.current === current) setUser(me)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: user !== null,
        login,
        register,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

// --------------------------------------------------------------------------
// Hook
// --------------------------------------------------------------------------
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>')
  }
  return ctx
}
