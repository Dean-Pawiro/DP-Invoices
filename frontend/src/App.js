import React, { useState, useEffect } from "react";
import { HashRouter, Routes, Route, Navigate } from "react-router-dom";
import API from "./api";
import Layout from "./components/Layout";
import { Skeleton } from "./components/ui";
import Dashboard from "./pages/Dashboard";
import Company from "./pages/Company";
import Clients from "./pages/Clients";
import InvoiceCreate from "./pages/InvoiceCreate";
import InvoiceEdit from "./pages/InvoiceEdit";
import InvoicePreview from "./pages/InvoicePreview";
import Invoices from "./pages/Invoices";
import Settings from "./pages/Settings";
import Login from "./pages/Login";
import PasswordChange from "./pages/PasswordChange";
import Users from "./pages/Users";

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    API.get("/api/auth/me", { headers: { Accept: "application/json" } })
      .then((res) => setUser(res.data.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const completePasswordChange = (username) => {
    setUser(
      (currentUser) => currentUser && { ...currentUser, username, must_change_password: false }
    );
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Loading">
        <Skeleton className="h-10 w-40" />
      </div>
    );
  }

  if (!user) return <Login onLogin={() => window.location.reload()} />;
  if (user.must_change_password) {
    return <PasswordChange username={user.username} onComplete={completePasswordChange} />;
  }

  // HashRouter keeps deep links and refreshes working on any static host and any base folder.
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout user={user} />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/company" element={<Company />} />
          <Route path="/clients" element={<Clients />} />
          <Route path="/invoice/create" element={<InvoiceCreate />} />
          <Route path="/invoices" element={<Invoices />} />
          <Route path="/InvoiceEdit/:id" element={<InvoiceEdit />} />
          <Route path="/invoice/:id/preview" element={<InvoicePreview />} />
          {user.role === "admin" && <Route path="/users" element={<Users user={user} />} />}
          <Route path="/settings" element={<Settings user={user} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}

export default App;
