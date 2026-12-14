/**
 * Single place to configure the backend API origin for all frontend requests.
 * Override at build time with VITE_API_BASE_URL if needed (for example, "" for same-origin local dev).
 */
export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ?? 'https://talent-market-scout-0e70.onrender.com'
).replace(/\/+$/, '')

export function apiUrl(path) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE_URL}${normalizedPath}`
}
