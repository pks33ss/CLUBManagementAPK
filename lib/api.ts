// frontend-web/lib/api.ts

import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios'

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000',
})

// ============================================
// CACHÉ EN MEMORIA PARA PETICIONES GET
// ============================================

interface CacheEntry {
  data: any
  timestamp: number
}

const cache = new Map<string, CacheEntry>()
const DEFAULT_TTL = 5 * 60 * 1000 // 5 minutos

// Rutas que NO se deben cachear (datos en tiempo real o autenticación)
const NO_CACHE_PATTERNS = [
  '/auth/',
  '/stat-sessions/', // por si hay polling en vivo
  '/match-events',   // eventos en vivo
  '/users/search',   // búsquedas (mejor no cachear)
  '/lookup',         // lookup de usuarios
]

function shouldCache(url: string): boolean {
  if (!url) return false
  return !NO_CACHE_PATTERNS.some((p) => url.includes(p))
}

function getCacheKey(config: InternalAxiosRequestConfig): string {
  // La clave es la URL + params serializados
  const params = config.params ? JSON.stringify(config.params) : ''
  return `${config.method}:${config.url}?${params}`
}

function invalidateCache(url?: string) {
  if (!url) {
    cache.clear()
    return
  }
  // Invalida cualquier caché que contenga esta URL base
  const baseUrl = url.split('?')[0]
  for (const key of cache.keys()) {
    if (key.includes(baseUrl)) cache.delete(key)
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
// RESPONSE INTERCEPTOR — REFRESH + CACHÉ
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
  (response) => {
    // 1. Guardar en caché si es un GET cacheable y la respuesta es 200
    if (
      response.config.method?.toLowerCase() === 'get' &&
      response.status === 200 &&
      shouldCache(response.config.url ?? '')
    ) {
      const key = getCacheKey(response.config)
      cache.set(key, {
        data: response.data,
        timestamp: Date.now(),
      })
    }
    return response
  },
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean
    }

    // Si no es 401 o ya se ha reintentado, no hacer nada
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
// CACHÉ MANUAL Y EXPORTS
// ============================================

/**
 * Ejecuta una petición GET con caché.
 * Si la respuesta está en caché y no ha expirado, la devuelve sin hacer la petición.
 * Si no, hace la petición y la guarda en caché.
 */
export async function cachedGet<T = any>(
  url: string,
  config?: InternalAxiosRequestConfig,
): Promise<T> {
  const key = `get:${url}?${config?.params ? JSON.stringify(config.params) : ''}`
  const hit = cache.get(key)

  if (hit && Date.now() - hit.timestamp < DEFAULT_TTL) {
    return hit.data as T
  }

  const response = await api.get<T>(url, config)
  cache.set(key, { data: response.data, timestamp: Date.now() })
  return response.data
}

/**
 * Invalida la caché.
 * - Sin argumento: limpia toda la caché.
 * - Con URL: limpia las entradas que contengan esa URL.
 */
export { invalidateCache }

export default api

export async function cachedFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttl = 5 * 60 * 1000,
): Promise<T> {
  const cached = cache.get(key)
  if (cached && Date.now() - cached.timestamp < ttl) {
    console.log(`🟢 [CACHE HIT] ${key}`)
    return cached.data as T
  }
  console.log(`🔴 [CACHE MISS] ${key}`)
  const data = await fetcher()
  cache.set(key, { data, timestamp: Date.now() })
  return data
}