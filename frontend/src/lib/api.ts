import axios from 'axios';

const apiBaseUrl = import.meta.env.VITE_API_URL
  || (import.meta.env.PROD || window.location.protocol === 'https:'
    ? '/api'
    : `${window.location.protocol}//${window.location.hostname}:8000/api`);

const api = axios.create({
  baseURL: apiBaseUrl,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
  withCredentials: false, // API routes use stateless Bearer token auth
});

// Interceptor to attach Bearer token
api.interceptors.request.use(
  (config) => {
    const token = sessionStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const authorization = error.config?.headers?.Authorization;
    const requestToken = typeof authorization === 'string'
      ? authorization.replace(/^Bearer\s+/i, '')
      : null;
    const currentToken = sessionStorage.getItem('token');

    if (error.response?.status === 401 && requestToken && requestToken === currentToken) {
      sessionStorage.removeItem('token');
      sessionStorage.removeItem('role');
      sessionStorage.removeItem('userId');
      sessionStorage.removeItem('userName');
      sessionStorage.removeItem('userEmail');
      sessionStorage.removeItem('department');
      sessionStorage.removeItem('countme_profile');
      sessionStorage.removeItem('countme_preferences');
      window.location.href = '/';
    }
    return Promise.reject(error);
  }
);

export default api;
