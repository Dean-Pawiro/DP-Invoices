import React, { useState } from "react";
import API from "../api";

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
      setError(requestError?.response?.data?.error || "Failed to update account");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="login-container">
      <form className="login-form" onSubmit={handleSubmit}>
        <h2>Change your password</h2>
        <p>You must set a new password before continuing.</p>
        {error && <div className="error">{error}</div>}
        <label htmlFor="account-username">Username</label>
        <input
          id="account-username"
          value={accountName}
          onChange={(event) => setAccountName(event.target.value)}
          autoComplete="username"
          required
        />
        <label htmlFor="current-password">Current password</label>
        <input
          id="current-password"
          type="password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          autoComplete="current-password"
          required
        />
        <label htmlFor="new-password">New password</label>
        <input
          id="new-password"
          type="password"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          autoComplete="new-password"
          minLength={8}
          required
        />
        <label htmlFor="confirm-password">Confirm new password</label>
        <input
          id="confirm-password"
          type="password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          autoComplete="new-password"
          minLength={8}
          required
        />
        <button type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save password"}
        </button>
      </form>
    </div>
  );
}
