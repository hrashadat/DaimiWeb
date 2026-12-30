/* Shared HTTPS API origin for the website, cashier panel, and installed PWA. */
window.API_BASE_URL = window.API_BASE_URL || 'https://daimi-backend.onrender.com';

window.apiUrl = function apiUrl(netlifyPath) {
  const apiBase = String(window.API_BASE_URL || '').trim().replace(/\/+$/, '');
  const endpoint = String(netlifyPath || '').replace(/^\/?\.netlify\/functions\//, '/api/');
  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${apiBase}${normalizedEndpoint}`;
};
