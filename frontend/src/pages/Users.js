import React, { useCallback, useEffect, useState } from "react";
import API, { errorMessage } from "../api";
import { useToast } from "../components/Toast";
import { Alert, EmptyState, Field, PageHeader, Skeleton } from "../components/ui";

export default function Users() {
  const { notify } = useToast();
  const [users, setUsers] = useState([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const fetchUsers = useCallback(async () => {
    try {
      const response = await API.get("/api/auth/users");
      setUsers(response.data);
    } catch (requestError) {
      notify(errorMessage(requestError, "Failed to load users"), "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    try {
      setSaving(true);
      await API.post("/api/auth/users", { username, password });
      notify(`User ${username} created`);
      setUsername("");
      setPassword("");
      await fetchUsers();
    } catch (requestError) {
      setError(errorMessage(requestError, "Failed to create user"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader title="Users" subtitle="New users are asked to change their password when they first sign in." />

      <section className="card mb-6 p-6" aria-labelledby="new-user">
        <h2 id="new-user" className="mb-4 font-semibold">
          Create user
        </h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <Alert>{error}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Username" htmlFor="nu-username">
              <input id="nu-username" className="field" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" required maxLength={191} />
            </Field>
            <Field label="Temporary password (min. 8 characters)" htmlFor="nu-password">
              <input id="nu-password" type="password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={8} required />
            </Field>
          </div>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? "Creating..." : "Create user"}
          </button>
        </form>
      </section>

      <section className="card overflow-hidden" aria-label="Existing users">
        {loading ? (
          <div className="space-y-2 p-5">
            {[0, 1, 2].map((n) => (
              <Skeleton key={n} className="h-10 w-full" />
            ))}
          </div>
        ) : users.length === 0 ? (
          <EmptyState title="No users" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th scope="col" className="th">Username</th>
                  <th scope="col" className="th">Role</th>
                  <th scope="col" className="th">Password change</th>
                  <th scope="col" className="th hidden sm:table-cell">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((user) => (
                  <tr key={user.id}>
                    <td className="td font-medium">{user.username}</td>
                    <td className="td capitalize">{user.role}</td>
                    <td className="td">{user.must_change_password ? "Required" : "Complete"}</td>
                    <td className="td hidden sm:table-cell">{user.created_at || ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
