import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 60000, // the backend can take ~50s to cold start
  headers: { 'Content-Type': 'application/json' },
});

// Attach token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('tickmark_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Handle 401 — redirect to login
api.interceptors.response.use(
  (res) => res,
  (error) => {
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
