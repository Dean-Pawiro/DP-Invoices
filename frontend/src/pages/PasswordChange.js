import React, { useState } from "react";
import API, { errorMessage } from "../api";
import AuthShell from "../components/AuthShell";
import { Alert, Field } from "../components/ui";

export default function PasswordChange({ username, onComplete }) {
  const [accountName, setAccountName] = useState(username || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match");
      return;
    }
    try {
      setSaving(true);
      await API.post("/api/auth/update", {
        username: accountName,
        password: currentPassword,
        newPassword,
      });
      onComplete(accountName);
    } catch (requestError) {
      setError(errorMessage(requestError, "Failed to update account"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell title="Change your password" subtitle="You must set a new password before continuing">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label="Username" htmlFor="pc-username">
          <input
            id="pc-username"
            className="field"
            value={accountName}
            onChange={(e) => setAccountName(e.target.value)}
            autoComplete="username"
            required
          />
        </Field>
        <Field label="Current password" htmlFor="pc-current">
          <input
            id="pc-current"
            type="password"
            className="field"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </Field>
        <Field label="New password" htmlFor="pc-new">
          <input
            id="pc-new"
            type="password"
            className="field"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
            minLength={8}
            required
          />
        </Field>
        <Field label="Confirm new password" htmlFor="pc-confirm">
          <input
            id="pc-confirm"
            type="password"
            className="field"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
            minLength={8}
            required
          />
        </Field>
        <button type="submit" className="btn-primary w-full" disabled={saving}>
          {saving ? "Saving..." : "Save and continue"}
        </button>
      </form>
    </AuthShell>
  );
}
