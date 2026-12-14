import axios, { type InternalAxiosRequestConfig } from 'axios';
import toast from 'react-hot-toast';

const api = axios.create({
  baseURL: '/api',
  timeout: 60000, // the backend can take ~50s to cold start
  headers: { 'Content-Type': 'application/json' },
});

// ─── "Connecting…" notice ────────────────────────────────────────────────────
// A request still waiting after a few seconds usually means the server is
// waking up. Say so, instead of leaving a spinner with no explanation. The
// assistant is excluded: it is expected to take a few seconds.
const SLOW_MS = 5000;
const SLOW_TOAST = 'slow-connection';
const slowRequests = new Set<number>();
let nextRequestId = 0;
type Tracked = InternalAxiosRequestConfig & { slowId?: number; slowTimer?: ReturnType<typeof setTimeout> };

const watchSlow = (config: Tracked) => {
  if (config.url?.startsWith('/assistant')) return;
  const id = ++nextRequestId;
  config.slowId = id;
  config.slowTimer = setTimeout(() => {
    slowRequests.add(id);
    toast.loading('Connecting to the server… this can take up to a minute after a quiet spell.', { id: SLOW_TOAST });
  }, SLOW_MS);
};

const doneSlow = (config?: Tracked) => {
  if (!config?.slowId) return;
  clearTimeout(config.slowTimer);
  if (slowRequests.delete(config.slowId) && slowRequests.size === 0) toast.dismiss(SLOW_TOAST);
};

// Attach token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('tickmark_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  watchSlow(config);
  return config;
});

// Handle 401 — redirect to login
api.interceptors.response.use(
  (res) => {
    doneSlow(res.config);
    return res;
  },
  (error) => {
    doneSlow(error.config);
    if (error.response?.status === 401) {
      localStorage.removeItem('tickmark_token');
      const path = window.location.pathname;
      // Clear the persisted auth store too, or AuthRoute bounces back to /dashboard.
      // Lazy import: authStore imports the api modules, which import this file.
      import('../store/authStore')
        .then(({ useAuthStore }) => useAuthStore.getState().logout())
        .catch(() => {})
        .finally(() => {
          if (path !== '/login' && path !== '/register') {
            window.location.href = '/login';
          }
        });
    }
    return Promise.reject(error);
  }
);

export default api;
