// frontend-web/lib/api.ts

import axios, {
  AxiosError,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios'

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000',
})

// ============================================
// CACHÉ EN MEMORIA + DEDUPLICACIÓN EN VUELO
// ============================================

interface CacheEntry {
  response: AxiosResponse
  timestamp: number
}

const cache = new Map<string, CacheEntry>()
/** Peticiones GET en curso: la 2ª llamada espera a la 1ª, no duplica red. */
const inflight = new Map<string, Promise<AxiosResponse>>()

const DEFAULT_TTL = 5 * 60 * 1000
const DEBUG = process.env.NODE_ENV !== 'production'

const NO_CACHE_PATTERNS = [
  '/auth/',
  '/stat-sessions/',
  '/match-events',
  '/users/search',
  '/lookup',
]

function shouldCache(url: string): boolean {
  if (!url) return false
  return !NO_CACHE_PATTERNS.some((p) => url.includes(p))
}

function makeKey(method: string, url: string, params?: any): string {
  if (!params || Object.keys(params).length === 0) {
    return `${method}:${url}`
  }
  return `${method}:${url}?${JSON.stringify(params)}`
}

export function invalidateCache(url?: string) {
  if (!url) {
    cache.clear()
    inflight.clear()
    return
  }
  const baseUrl = url.split('?')[0]
  for (const key of Array.from(cache.keys())) {
    if (key.includes(baseUrl)) cache.delete(key)
  }
  for (const key of Array.from(inflight.keys())) {
    if (key.includes(baseUrl)) inflight.delete(key)
  }
}

// ============================================
// REQUEST INTERCEPTOR
// ============================================

api.interceptors.request.use(
  (config) => {
    const isAuthRoute =
      config.url?.includes('/auth/login') ||
      config.url?.includes('/auth/register') ||
      config.url?.includes('/auth/refresh') ||
      config.url?.includes('/auth/google')

    if (!isAuthRoute) {
      const token = localStorage.getItem('token')
      if (token) {
        config.headers.Authorization = `Bearer ${token}`
      }
    }
    return config
  },
  (error) => Promise.reject(error),
)

// ============================================
// RESPONSE INTERCEPTOR — REFRESH
// (la caché la gestiona el wrapper de api.get)
// ============================================

let isRefreshing = false
let pendingQueue: Array<{
  resolve: (token: string) => void
  reject: (error: any) => void
}> = []

function processQueue(error: any, token: string | null = null) {
  pendingQueue.forEach((p) => {
    if (error) p.reject(error)
    else p.resolve(token!)
  })
  pendingQueue = []
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean
    }

    if (error.response?.status !== 401 || originalRequest._retry) {
      return Promise.reject(error)
    }

    const url = originalRequest.url ?? ''
    if (
      url.includes('/auth/login') ||
      url.includes('/auth/register') ||
      url.includes('/auth/refresh') ||
      url.includes('/auth/google')
    ) {
      return Promise.reject(error)
    }

    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        pendingQueue.push({
          resolve: (newToken: string) => {
            originalRequest.headers.Authorization = `Bearer ${newToken}`
            originalRequest._retry = true
            resolve(api(originalRequest))
          },
          reject,
        })
      })
    }

    originalRequest._retry = true
    isRefreshing = true

    try {
      const refreshToken = localStorage.getItem('refreshToken')
      if (!refreshToken) {
        throw new Error('No refresh token')
      }

      const response = await axios.post(
        `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000'}/auth/refresh`,
        { refreshToken },
      )

      const newAccessToken: string = response.data.accessToken
      const newRefreshToken: string | undefined = response.data.refreshToken

      localStorage.setItem('token', newAccessToken)
      if (newRefreshToken) {
        localStorage.setItem('refreshToken', newRefreshToken)
      }

      originalRequest.headers.Authorization = `Bearer ${newAccessToken}`
      processQueue(null, newAccessToken)

      return api(originalRequest)
    } catch (refreshError) {
      processQueue(refreshError, null)

      localStorage.removeItem('token')
      localStorage.removeItem('refreshToken')
      localStorage.removeItem('user')

      if (
        typeof window !== 'undefined' &&
        !window.location.pathname.startsWith('/login')
      ) {
        window.location.href = '/login'
      }

      return Promise.reject(refreshError)
    } finally {
      isRefreshing = false
    }
  },
)

// ============================================
// GET CON CACHÉ + DEDUPLICACIÓN
// Toda llamada a api.get pasa por aquí.
// ============================================

const rawGet = api.get.bind(api)

;(api as any).get = function dedupedGet<T = any>(
  url: string,
  config?: any,
): Promise<AxiosResponse<T>> {
  const cacheable = shouldCache(url)
  const key = makeKey('get', url, config?.params)

  if (cacheable) {
    const hit = cache.get(key)
    if (hit && Date.now() - hit.timestamp < DEFAULT_TTL) {
      if (DEBUG) console.log(`🟢 [HIT] ${key}`)
      return Promise.resolve(hit.response as AxiosResponse<T>)
    }

    const pending = inflight.get(key)
    if (pending) {
      if (DEBUG) console.log(`🟡 [DEDUP] ${key}`)
      return pending as Promise<AxiosResponse<T>>
    }
  }

  if (DEBUG) console.log(`🔴 [NET] ${key}`)

  const promise = rawGet<T>(url, config).then(
    (response) => {
      if (cacheable) {
        cache.set(key, { response, timestamp: Date.now() })
      }
      inflight.delete(key)
      return response
    },
    (err) => {
      inflight.delete(key)
      throw err
    },
  )

  if (cacheable) inflight.set(key, promise as Promise<AxiosResponse>)
  return promise
}

// ============================================
// CACHÉ MANUAL
// ============================================

/**
 * Ejecuta una petición GET con caché y deduplicación.
 * Devuelve directamente `response.data`.
 */
export async function cachedGet<T = any>(
  url: string,
  config?: any,
): Promise<T> {
  const response = await api.get<T>(url, config)
  return response.data
}

export default api