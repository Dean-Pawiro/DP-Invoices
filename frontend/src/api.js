import axios from "axios";

const API = axios.create({
  baseURL: "",
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true,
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
