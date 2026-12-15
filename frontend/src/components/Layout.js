import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import API from "../api";
import logo from "../logo.png";
import { useTheme } from "../theme";
import packageInfo from "../../package.json";

const icon = (d) => (
  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <path d={d} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const NAV = [
  { to: "/", label: "Dashboard", end: true, icon: icon("M3 12l9-9 9 9M5 10v10h5v-6h4v6h5V10") },
  { to: "/invoices", label: "Invoices", icon: icon("M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h6") },
  { to: "/invoice/create", label: "New invoice", icon: icon("M12 5v14M5 12h14") },
  { to: "/clients", label: "Clients", icon: icon("M16 11a4 4 0 10-8 0 4 4 0 008 0zM4 21a8 8 0 0116 0") },
  { to: "/company", label: "Company", icon: icon("M4 21V5l8-2v18M12 9h8v12M7 8h2M7 12h2M7 16h2") },
  { to: "/users", label: "Users", adminOnly: true, icon: icon("M17 20v-2a4 4 0 00-4-4H7a4 4 0 00-4 4v2M10 10a4 4 0 100-8 4 4 0 000 8zM21 20v-2a4 4 0 00-3-3.9") },
  { to: "/settings", label: "Settings", icon: icon("M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z") },
];

function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === "dark";
  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="btn-ghost w-full justify-start gap-3 px-3"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
    >
      {icon(dark ? "M12 3v2m0 14v2M5 12H3m18 0h-2M6.3 6.3L4.9 4.9m14.2 14.2l-1.4-1.4M6.3 17.7l-1.4 1.4m14.2-14.2l-1.4 1.4M16 12a4 4 0 11-8 0 4 4 0 018 0z" : "M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z")}
      {dark ? "Light mode" : "Dark mode"}
    </button>
  );
}

export default function Layout({ user }) {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => event.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const logout = async () => {
    try {
      await API.post("/api/auth/logout");
    } finally {
      window.location.reload();
    }
  };

  const links = NAV.filter((item) => !item.adminOnly || user?.role === "admin");

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2 px-5 text-lg font-semibold">
        <img src={logo} alt="" className="h-8 w-8" />
        DP Invoices
      </div>
      <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
        {links.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-brand-50 text-brand-700 dark:bg-brand-600/20 dark:text-brand-300"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`
            }
          >
            {item.icon}
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="space-y-1 border-t border-slate-200 px-3 py-3 dark:border-slate-800">
        <div className="truncate px-3 pb-1 text-xs text-slate-500 dark:text-slate-400">
          Signed in as <span className="font-medium">{user?.username}</span>
        </div>
        <ThemeToggle />
        <button type="button" onClick={logout} className="btn-ghost w-full justify-start gap-3 px-3">
          {icon("M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9")}
          Log out
        </button>
        <div className="px-3 pt-2 text-xs text-slate-500 dark:text-slate-400">Version {packageInfo.version}</div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-slate-900"
      >
        Skip to content
      </a>

      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:block">
        {sidebar}
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900 lg:hidden">
        <button
          type="button"
          className="btn-ghost"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          aria-expanded={open}
        >
          {icon("M4 6h16M4 12h16M4 18h16")}
        </button>
        <span className="font-medium">DP Invoices</span>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/60" onClick={() => setOpen(false)} aria-hidden="true" />
          <aside
            className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-white shadow-xl dark:bg-slate-900"
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
          >
            {sidebar}
          </aside>
        </div>
      )}

      <main id="main" className="lg:pl-64">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
