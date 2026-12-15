import React, { useState } from "react";
import API, { errorMessage } from "../api";
import AuthShell from "../components/AuthShell";
import { Alert, Field } from "../components/ui";

export default function Login({ onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    try {
      setBusy(true);
      await API.post("/api/auth/login", { username, password });
      onLogin();
    } catch (err) {
      setError(err.response ? errorMessage(err, "Login failed") : "Network error");
      setBusy(false);
    }
  };

  return (
    <AuthShell title="DP Invoices" subtitle="Sign in to manage your invoices">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label="Username" htmlFor="username">
          <input
            id="username"
            className="field"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoFocus
            required
          />
        </Field>
        <Field label="Password" htmlFor="password">
          <input
            id="password"
            type="password"
            className="field"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </Field>
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AuthShell>
  );
}
