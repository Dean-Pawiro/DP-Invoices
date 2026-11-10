import React, { useCallback, useEffect, useRef, useState } from "react";
import API, { errorMessage } from "../api";
import { useToast } from "../components/Toast";
import { Alert, ConfirmDialog, Field, PageHeader } from "../components/ui";
import { useTheme } from "../theme";

const MAX_IMPORT_BYTES = 25 * 1024 * 1024;

function AccountTab() {
  const { notify } = useToast();
  const [form, setForm] = useState({ username: "", password: "", newPassword: "", confirmPassword: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    API.get("/api/auth/me")
      .then((res) => setForm((f) => ({ ...f, username: res?.data?.user?.username || "" })))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const setField = (name) => (event) => setForm((f) => ({ ...f, [name]: event.target.value }));

  const handleSave = async (event) => {
    event.preventDefault();
    setError("");
    if (form.newPassword && form.newPassword !== form.confirmPassword) {
      setError("New passwords do not match");
      return;
    }
    try {
      setSaving(true);
      await API.post("/api/auth/update", {
        username: form.username,
        password: form.password,
        newPassword: form.newPassword,
      });
      notify("Account updated");
      setForm((f) => ({ ...f, password: "", newPassword: "", confirmPassword: "" }));
    } catch (err) {
      setError(errorMessage(err, "Failed to update account"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card max-w-xl p-6" aria-labelledby="acct">
      <h2 id="acct" className="mb-1 font-semibold">
        Account
      </h2>
      <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
        Enter your current password to change your username or password.
      </p>
      <form onSubmit={handleSave} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label="Username" htmlFor="st-username">
          <input id="st-username" className="field" value={form.username} onChange={setField("username")} autoComplete="username" required disabled={loading} />
        </Field>
        <Field label="Current password" htmlFor="st-current">
          <input id="st-current" type="password" className="field" value={form.password} onChange={setField("password")} autoComplete="current-password" required disabled={loading} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="New password" htmlFor="st-new">
            <input id="st-new" type="password" className="field" value={form.newPassword} onChange={setField("newPassword")} autoComplete="new-password" minLength={8} disabled={loading} />
          </Field>
          <Field label="Confirm new password" htmlFor="st-confirm">
            <input id="st-confirm" type="password" className="field" value={form.confirmPassword} onChange={setField("confirmPassword")} autoComplete="new-password" disabled={loading} />
          </Field>
        </div>
        <button type="submit" className="btn-primary" disabled={loading || saving}>
          {saving ? "Saving..." : "Save"}
        </button>
      </form>
    </section>
  );
}

function AppearanceTab() {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === "dark";
  return (
    <section className="card max-w-xl p-6" aria-labelledby="appearance">
      <h2 id="appearance" className="mb-4 font-semibold">
        Appearance
      </h2>
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-sm font-medium">Dark mode</div>
          <div className="text-sm text-slate-500 dark:text-slate-400">Reduce glare with a darker color scheme.</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={dark}
          aria-label="Dark mode"
          onClick={toggleTheme}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${dark ? "bg-brand-600" : "bg-slate-300"}`}
        >
          <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${dark ? "translate-x-5" : ""}`} />
        </button>
      </div>
    </section>
  );
}

function DataTab() {
  const { notify } = useToast();
  const fileInput = useRef(null);
  const [status, setStatus] = useState({ loading: true, ok: null, path: "", tables: null, error: "", checkedAt: null });
  const [backups, setBackups] = useState([]);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState("");
  const [confirm, setConfirm] = useState(null);

  const checkStatus = useCallback(async () => {
    setStatus((s) => ({ ...s, loading: true }));
    try {
      const { data } = await API.get("/api/database/status");
      setStatus({ loading: false, ok: data.ok === true, path: data.path || "", tables: data.tables || null, error: data.error || "", checkedAt: new Date() });
    } catch (err) {
      setStatus({ loading: false, ok: false, path: "", tables: null, error: errorMessage(err, "Failed to check database status"), checkedAt: new Date() });
    }
  }, []);

  const fetchBackups = useCallback(async () => {
    try {
      const { data } = await API.get("/api/database/backups");
      const list = data?.backups || [];
      setBackups(list);
      setSelected((current) => (list.includes(current) ? current : list[0] || ""));
    } catch (err) {
      notify(errorMessage(err, "Failed to load backups"), "error");
    }
  }, [notify]);

  useEffect(() => {
    checkStatus();
    fetchBackups();
  }, [checkStatus, fetchBackups]);

  const handleExport = async () => {
    try {
      setBusy("export");
      const response = await API.get("/api/database/export", { responseType: "blob" });
      const url = URL.createObjectURL(new Blob([response.data], { type: "application/sql" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `dp-invoices-backup-${new Date().toISOString().split("T")[0]}.sql`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      notify("Backup downloaded");
    } catch (err) {
      notify("Failed to export database", "error");
    } finally {
      setBusy("");
    }
  };

  const handleFilePicked = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".sql")) {
      notify("Please select a .sql backup file", "error");
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      notify("File is too large (25 MB maximum)", "error");
      return;
    }
    setConfirm({
      title: "Replace all data?",
      message: `Importing "${file.name}" replaces ALL current data. A safety backup of the current data is saved first.`,
      label: "Import",
      run: async () => {
        const formData = new FormData();
        formData.append("database", file);
        const { data } = await API.post("/api/database/import", formData, { headers: { "Content-Type": "multipart/form-data" } });
        return data.message || "Database imported";
      },
    });
  };

  const askRestore = () =>
    setConfirm({
      title: "Restore this backup?",
      message: `"${selected}" will replace all current data. A safety backup of the current data is saved first.`,
      label: "Restore",
      run: async () => (await API.post("/api/database/backups/use", { filename: selected })).data.message || "Backup restored",
    });

  const askDeleteAll = () =>
    setConfirm({
      title: "Delete all backups?",
      message: "All backup files stored on the server will be permanently deleted.",
      label: "Delete all",
      danger: true,
      run: async () => `Deleted ${(await API.post("/api/database/backups/delete-all")).data.deleted || 0} backups`,
    });

  const runConfirmed = async () => {
    try {
      setBusy("confirm");
      const message = await confirm.run();
      notify(message);
      setConfirm(null);
      await Promise.all([checkStatus(), fetchBackups()]);
    } catch (err) {
      notify(errorMessage(err, "Operation failed"), "error");
      setConfirm(null);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-6">
      <section className="card p-6" aria-labelledby="db-status">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="db-status" className="font-semibold">
              Database status
            </h2>
            {status.path && <p className="text-sm text-slate-500 dark:text-slate-400">{status.path}</p>}
          </div>
          <div className="flex items-center gap-3">
            <span
              role="status"
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                status.loading
                  ? "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  : status.ok
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                  : "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300"
              }`}
            >
              {status.loading ? "Checking..." : status.ok ? "Connected" : "Offline"}
            </span>
            <button type="button" className="btn-secondary px-3 py-1" onClick={checkStatus} disabled={status.loading}>
              Refresh
            </button>
          </div>
        </div>
        {status.error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{status.error}</p>}
        {status.tables && (
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {Object.entries(status.tables).map(([name, count]) => (
              <div key={name} className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800">
                <dt className="text-xs capitalize text-slate-500 dark:text-slate-400">{name.replace("_", " ")}</dt>
                <dd className="font-semibold tabular-nums">{count}</dd>
              </div>
            ))}
          </dl>
        )}
        {status.checkedAt && <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Last checked {status.checkedAt.toLocaleTimeString()}</p>}
      </section>

      <section className="card p-6" aria-labelledby="db-export">
        <h2 id="db-export" className="font-semibold">
          Export and import
        </h2>
        <p className="mb-4 mt-1 text-sm text-slate-500 dark:text-slate-400">
          Download a full .sql backup, or replace all data from a backup file (25 MB maximum).
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={handleExport} disabled={busy === "export"}>
            {busy === "export" ? "Exporting..." : "Export database"}
          </button>
          <button type="button" className="btn-secondary" onClick={() => fileInput.current?.click()}>
            Import database...
          </button>
          <input ref={fileInput} type="file" accept=".sql" className="sr-only" tabIndex={-1} onChange={handleFilePicked} aria-label="Choose .sql backup file" />
        </div>
      </section>

      <section className="card p-6" aria-labelledby="db-backups">
        <h2 id="db-backups" className="font-semibold">
          Server backups
        </h2>
        <p className="mb-4 mt-1 text-sm text-slate-500 dark:text-slate-400">
          A safety backup is saved automatically before every import or restore.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Backup file"
            className="field max-w-xs"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            disabled={backups.length === 0}
          >
            {backups.length === 0 ? <option value="">No backups found</option> : backups.map((file) => <option key={file}>{file}</option>)}
          </select>
          <button type="button" className="btn-secondary" onClick={fetchBackups}>
            Refresh
          </button>
          <button type="button" className="btn-primary" onClick={askRestore} disabled={!selected}>
            Restore
          </button>
          <button type="button" className="btn-danger" onClick={askDeleteAll} disabled={backups.length === 0}>
            Delete all
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.title}
        message={confirm?.message}
        confirmLabel={confirm?.label}
        danger={confirm?.danger !== false}
        busy={busy === "confirm"}
        onConfirm={runConfirmed}
        onCancel={() => busy !== "confirm" && setConfirm(null)}
      />
    </div>
  );
}

export default function Settings({ user }) {
  const isAdmin = user?.role === "admin";
  const tabs = [
    { id: "account", label: "Account" },
    { id: "appearance", label: "Appearance" },
    ...(isAdmin ? [{ id: "data", label: "Data" }] : []),
  ];
  const [active, setActive] = useState("account");

  return (
    <div>
      <PageHeader title="Settings" />
      <div role="tablist" aria-label="Settings sections" className="mb-6 flex gap-1 border-b border-slate-200 dark:border-slate-800">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={active === tab.id}
            aria-controls={`panel-${tab.id}`}
            onClick={() => setActive(tab.id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
              active === tab.id
                ? "border-brand-600 text-brand-700 dark:text-brand-300"
                : "border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${active}`} aria-labelledby={`tab-${active}`}>
        {active === "account" && <AccountTab />}
        {active === "appearance" && <AppearanceTab />}
        {active === "data" && isAdmin && <DataTab />}
      </div>
    </div>
  );
}
