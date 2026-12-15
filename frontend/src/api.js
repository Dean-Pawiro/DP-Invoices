import axios from "axios";

const API = axios.create({
  baseURL: "",
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true,
});

// An expired session goes back to the login page. Only for reads: a failed save
// shows its error instead, so a half-written invoice is not thrown away.
API.interceptors.response.use(undefined, (error) => {
  const { method, url = "" } = error.config || {};
  if (error.response?.status === 401 && method === "get" && !url.startsWith("/api/auth/me")) {
    window.location.reload();
  }
  return Promise.reject(error);
});

/**
 * URL for links opened outside axios (new tab, iframe).
 * The CRA dev server only proxies JSON requests, so in development those links
 * must target the PHP server directly; in production /api is on the same origin.
 */
export function apiUrl(path) {
  const base = process.env.NODE_ENV === "development" ? "http://localhost:5000" : "";
  return `${base}/api${path}`;
}

export function errorMessage(error, fallback) {
  return error?.response?.data?.error || error?.message || fallback;
}

export default API;
