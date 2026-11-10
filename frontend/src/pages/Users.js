import React, { useEffect, useState } from "react";
import API from "../api";

export default function Users() {
  const [users, setUsers] = useState([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const response = await API.get("/api/auth/users");
      setUsers(response.data);
      setError("");
    } catch (requestError) {
      setError(requestError?.response?.data?.error || "Failed to load users");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    try {
      setSaving(true);
      await API.post("/api/auth/users", { username, password });
      setUsername("");
      setPassword("");
      await fetchUsers();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || "Failed to create user");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main style={{ padding: 20 }}>
      <h2>User Management</h2>
      <p>New users will be asked to change their password when they first sign in.</p>
      {error && <div className="error">{error}</div>}
      <form onSubmit={handleSubmit} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <label>
          Username
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="off"
            required
            maxLength={191}
          />
        </label>
        <label>
          Temporary password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            minLength={8}
            required
          />
        </label>
        <button type="submit" disabled={saving}>
          {saving ? "Creating..." : "Create user"}
        </button>
      </form>
      <h3>Existing users</h3>
      {loading ? (
        <p>Loading users...</p>
      ) : (
        <table>
          <thead>
            <tr><th>Username</th><th>Role</th><th>First login password change</th><th>Created</th></tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id}>
                <td>{user.username}</td>
                <td>{user.role}</td>
                <td>{user.must_change_password ? "Required" : "Complete"}</td>
                <td>{user.created_at || ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
