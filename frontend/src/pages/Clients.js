import React, { useCallback, useEffect, useMemo, useState } from "react";
import API, { errorMessage } from "../api";
import { useToast } from "../components/Toast";
import { ConfirmDialog, EmptyState, Field, Icon, Modal, PageHeader, Skeleton } from "../components/ui";

const EMPTY = { contact_person: "", company_name: "", email: "", phone: "", address: "" };

const escapeCsvValue = (value) => {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export default function Clients() {
  const { notify } = useToast();
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(null);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchClients = useCallback(() => {
    return API.get("/api/clients")
      .then((res) => setClients(res.data))
      .catch((err) => notify(errorMessage(err, "Failed to load clients"), "error"))
      .finally(() => setLoading(false));
  }, [notify]);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return clients;
    return clients.filter((c) =>
      [c.contact_person, c.company_name, c.email, c.phone].some((v) => (v || "").toLowerCase().includes(term))
    );
  }, [clients, search]);

  const openForm = (client) => {
    setFormError("");
    setForm(client ? { ...EMPTY, ...client } : { ...EMPTY });
  };

  const closeForm = () => !saving && setForm(null);

  const setField = (name) => (event) => setForm((current) => ({ ...current, [name]: event.target.value }));

  const handleSave = async (event) => {
    event.preventDefault();
    if (!form.contact_person.trim()) {
      setFormError("Contact person is required");
      return;
    }
    try {
      setSaving(true);
      const payload = {
        contact_person: form.contact_person,
        company_name: form.company_name || "",
        email: form.email || "",
        phone: form.phone || "",
        address: form.address || "",
      };
      if (form.id) {
        await API.put(`/api/clients/${form.id}`, payload);
        notify("Client updated");
      } else {
        await API.post("/api/clients", payload);
        notify("Client added");
      }
      setForm(null);
      await fetchClients();
    } catch (err) {
      setFormError(errorMessage(err, "Failed to save client"));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    try {
      setDeleting(true);
      await API.delete(`/api/clients/${pendingDelete.id}`);
      notify("Client deleted");
      setPendingDelete(null);
      await fetchClients();
    } catch (err) {
      notify(errorMessage(err, "Failed to delete client"), "error");
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = () => {
    const headers = ["Contact Person", "Company Name", "Email", "Phone", "Address"];
    const rows = filtered.map((c) => [c.contact_person, c.company_name, c.email, c.phone, c.address]);
    const csv = [headers, ...rows].map((row) => row.map(escapeCsvValue).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `clients-${new Date().toISOString().split("T")[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHeader title="Clients" subtitle={`${clients.length} total`}>
        <button type="button" className="btn-secondary" onClick={handleExportCsv} disabled={filtered.length === 0}>
          Export CSV
        </button>
        <button type="button" className="btn-primary" onClick={() => openForm(null)}>
          + Add client
        </button>
      </PageHeader>

      <div className="card mb-4 p-4">
        <label className="label" htmlFor="client-search">
          Search
        </label>
        <input
          id="client-search"
          type="search"
          className="field sm:max-w-sm"
          placeholder="Name, company, email, phone"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <div className="space-y-2 p-5">
            {[0, 1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-10 w-full" />
            ))}
          </div>
        ) : clients.length === 0 ? (
          <EmptyState title="No clients yet" message="Add a client so you can invoice them.">
            <button type="button" className="btn-primary" onClick={() => openForm(null)}>
              Add client
            </button>
          </EmptyState>
        ) : filtered.length === 0 ? (
          <EmptyState title="No matching clients" message="Try a different search." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th scope="col" className="th">Contact</th>
                  <th scope="col" className="th hidden md:table-cell">Company</th>
                  <th scope="col" className="th">Email</th>
                  <th scope="col" className="th hidden lg:table-cell">Phone</th>
                  <th scope="col" className="th hidden lg:table-cell">Address</th>
                  <th scope="col" className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="td font-medium">{c.contact_person}</td>
                    <td className="td hidden md:table-cell">{c.company_name || "—"}</td>
                    <td className="td">{c.email || "—"}</td>
                    <td className="td hidden lg:table-cell">{c.phone || "—"}</td>
                    <td className="td hidden max-w-[14rem] truncate lg:table-cell">{c.address || "—"}</td>
                    <td className="td">
                      <div className="flex justify-end gap-1">
                        <button type="button" className="btn-ghost" title="Edit client" aria-label={`Edit ${c.contact_person}`} onClick={() => openForm(c)}>
                          {Icon.edit}
                        </button>
                        <button type="button" className="btn-ghost text-red-600 dark:text-red-400" title="Delete client" aria-label={`Delete ${c.contact_person}`} onClick={() => setPendingDelete(c)}>
                          {Icon.trash}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(form)}
        title={form?.id ? "Edit client" : "Add client"}
        onClose={closeForm}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={closeForm} disabled={saving}>
              Cancel
            </button>
            <button type="submit" form="client-form" className="btn-primary" disabled={saving}>
              {saving ? "Saving..." : form?.id ? "Update client" : "Add client"}
            </button>
          </>
        }
      >
        {form && (
          <form id="client-form" onSubmit={handleSave} className="space-y-4" noValidate>
            <Field label="Contact person *" htmlFor="cl-contact" error={formError}>
              <input id="cl-contact" className={`field ${formError ? "field-error" : ""}`} value={form.contact_person} onChange={setField("contact_person")} required />
            </Field>
            <Field label="Company name" htmlFor="cl-company">
              <input id="cl-company" className="field" value={form.company_name || ""} onChange={setField("company_name")} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Email" htmlFor="cl-email">
                <input id="cl-email" type="email" className="field" value={form.email || ""} onChange={setField("email")} />
              </Field>
              <Field label="Phone" htmlFor="cl-phone">
                <input id="cl-phone" className="field" value={form.phone || ""} onChange={setField("phone")} />
              </Field>
            </div>
            <Field label="Address" htmlFor="cl-address">
              <textarea id="cl-address" className="field" rows={2} value={form.address || ""} onChange={setField("address")} />
            </Field>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete client?"
        message={`${pendingDelete?.contact_person || "This client"} will be permanently deleted. Clients with invoices cannot be deleted.`}
        confirmLabel="Delete"
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => !deleting && setPendingDelete(null)}
      />
    </div>
  );
}
