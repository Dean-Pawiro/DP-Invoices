import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import API, { apiUrl, errorMessage } from "../api";
import { useToast } from "../components/Toast";
import { ConfirmDialog, EmptyState, Icon, PageHeader, Skeleton, StatusBadge, money } from "../components/ui";

const PAGE_SIZES = [10, 25, 50];
const COLUMNS = [
  { key: "invoice", label: "Invoice #" },
  { key: "client", label: "Client" },
  { key: "project", label: "Project", hide: true },
  { key: "date", label: "Date", hide: true },
  { key: "status", label: "Status" },
  { key: "total", label: "Total", right: true },
];

const SORTERS = {
  invoice: (a, b) => (a.invoice_number || "").localeCompare(b.invoice_number || "", undefined, { numeric: true }),
  client: (a, b) => (a.contact_person || "").localeCompare(b.contact_person || ""),
  project: (a, b) => (a.project || "").localeCompare(b.project || ""),
  date: (a, b) => String(a.invoice_date || "").localeCompare(String(b.invoice_date || "")) || a.id - b.id,
  status: (a, b) => (a.status || "").localeCompare(b.status || ""),
  total: (a, b) => (Number(a.subtotal) || 0) - (Number(b.subtotal) || 0),
};

const escapeCsvValue = (value) => {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export default function Invoices() {
  const { notify } = useToast();
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [clientFilter, setClientFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sortKey, setSortKey] = useState("date");
  const [sortDir, setSortDir] = useState("desc");
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchInvoices = useCallback(() => {
    return API.get("/api/invoices")
      .then((res) => setInvoices(res.data))
      .catch((err) => notify(errorMessage(err, "Failed to fetch invoices"), "error"))
      .finally(() => setLoading(false));
  }, [notify]);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  const clients = useMemo(
    () => [...new Set(invoices.map((i) => i.contact_person).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [invoices]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = invoices.filter((inv) => {
      if (statusFilter && (inv.status || "Unpaid") !== statusFilter) return false;
      if (clientFilter && inv.contact_person !== clientFilter) return false;
      if (fromDate && String(inv.invoice_date) < fromDate) return false;
      if (toDate && String(inv.invoice_date) > toDate) return false;
      if (!term) return true;
      return [inv.invoice_number, inv.contact_person, inv.company_name, inv.project].some((v) =>
        (v || "").toLowerCase().includes(term)
      );
    });
    const sorter = SORTERS[sortKey];
    rows.sort((a, b) => (sortDir === "asc" ? sorter(a, b) : sorter(b, a)));
    return rows;
  }, [invoices, search, statusFilter, clientFilter, fromDate, toDate, sortKey, sortDir]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const filtersActive = Boolean(search || statusFilter || clientFilter || fromDate || toDate);

  const resetPage = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const toggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((dir) => (dir === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "date" || key === "total" ? "desc" : "asc");
    }
  };

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("");
    setClientFilter("");
    setFromDate("");
    setToDate("");
    setPage(1);
  };

  const handleStatusChange = (id, status) => {
    API.patch(`/api/invoices/${id}`, { status })
      .then(() => {
        notify(`Status changed to ${status}`);
        return fetchInvoices();
      })
      .catch((err) => notify(errorMessage(err, "Failed to update status"), "error"));
  };

  const confirmDelete = async () => {
    try {
      setDeleting(true);
      await API.delete(`/api/invoices/${pendingDelete.id}`);
      notify(`Invoice ${pendingDelete.invoice_number || pendingDelete.id} deleted`);
      setPendingDelete(null);
      await fetchInvoices();
    } catch (err) {
      notify(errorMessage(err, "Failed to delete invoice"), "error");
    } finally {
      setDeleting(false);
    }
  };

  const handleDownloadPdf = async (inv) => {
    try {
      const response = await API.get(`/api/invoices/${inv.id}/pdf/${encodeURIComponent(inv.invoice_number || inv.id)}`, {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([response.data], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      const cleanName = String(inv.invoice_number || inv.id).replace(/^Invoice-/, "");
      link.download = `invoice-${cleanName}${inv.status ? `-${inv.status}` : ""}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      let message = err.message || "Unknown error";
      if (err.response?.data instanceof Blob) {
        try {
          message = JSON.parse(await err.response.data.text()).error || message;
        } catch {
          /* keep generic message */
        }
      }
      notify(`Failed to download PDF: ${message}`, "error");
    }
  };

  const handleExportCsv = () => {
    const headers = ["ID", "Invoice #", "Client", "Project", "Date", "Status", "Total", "Paid Date", "Advance Date"];
    const rows = filtered.map((inv) => [
      inv.id,
      inv.invoice_number,
      inv.contact_person,
      inv.project,
      inv.invoice_date,
      inv.status,
      (Number(inv.subtotal) || 0).toFixed(2),
      inv.paid_at,
      inv.advance_paid_at,
    ]);
    const csv = [headers, ...rows].map((row) => row.map(escapeCsvValue).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `invoices-${new Date().toISOString().split("T")[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const rangeStart = filtered.length === 0 ? 0 : (currentPage - 1) * pageSize + 1;

  return (
    <div>
      <PageHeader title="Invoices" subtitle={`${invoices.length} total`}>
        <button type="button" className="btn-secondary" onClick={handleExportCsv} disabled={filtered.length === 0}>
          Export CSV
        </button>
        <Link to="/invoice/create" className="btn-primary">
          + New invoice
        </Link>
      </PageHeader>

      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="sm:col-span-2 lg:col-span-1">
          <label className="label" htmlFor="inv-search">
            Search
          </label>
          <input
            id="inv-search"
            type="search"
            className="field"
            placeholder="Invoice #, client, project"
            value={search}
            onChange={(e) => resetPage(setSearch)(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="inv-status">
            Status
          </label>
          <select id="inv-status" className="field" value={statusFilter} onChange={(e) => resetPage(setStatusFilter)(e.target.value)}>
            <option value="">All statuses</option>
            <option value="Paid">Paid</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Advance">Advance</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="inv-client">
            Client
          </label>
          <select id="inv-client" className="field" value={clientFilter} onChange={(e) => resetPage(setClientFilter)(e.target.value)}>
            <option value="">All clients</option>
            {clients.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="inv-from">
            From
          </label>
          <input id="inv-from" type="date" className="field" value={fromDate} onChange={(e) => resetPage(setFromDate)(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="inv-to">
            To
          </label>
          <input id="inv-to" type="date" className="field" value={toDate} onChange={(e) => resetPage(setToDate)(e.target.value)} />
        </div>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <div className="space-y-2 p-5">
            {[0, 1, 2, 3, 4].map((n) => (
              <Skeleton key={n} className="h-10 w-full" />
            ))}
          </div>
        ) : invoices.length === 0 ? (
          <EmptyState title="No invoices yet" message="Create your first invoice to get started.">
            <Link to="/invoice/create" className="btn-primary">
              Create invoice
            </Link>
          </EmptyState>
        ) : filtered.length === 0 ? (
          <EmptyState title="No matching invoices" message="Try changing or clearing the filters.">
            {filtersActive && (
              <button type="button" className="btn-secondary" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-200 dark:border-slate-800">
                <tr>
                  {COLUMNS.map((col) => (
                    <th
                      key={col.key}
                      scope="col"
                      className={`th ${col.hide ? "hidden md:table-cell" : ""} ${col.right ? "text-right" : ""}`}
                      aria-sort={sortKey === col.key ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                    >
                      <button type="button" className="inline-flex items-center gap-1 uppercase hover:text-slate-900 dark:hover:text-white" onClick={() => toggleSort(col.key)}>
                        {col.label}
                        <span aria-hidden="true">{sortKey === col.key ? (sortDir === "asc" ? "↑" : "↓") : ""}</span>
                      </button>
                    </th>
                  ))}
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visible.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="td font-medium">{inv.invoice_number || "N/A"}</td>
                    <td className="td">{inv.contact_person || "N/A"}</td>
                    <td className="td hidden max-w-[14rem] truncate md:table-cell">{inv.project || "—"}</td>
                    <td className="td hidden whitespace-nowrap md:table-cell">{inv.invoice_date || "—"}</td>
                    <td className="td">
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge status={inv.status} />
                        <select
                          aria-label={`Change status of invoice ${inv.invoice_number}`}
                          className="rounded border border-slate-300 bg-white px-1 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                          value={inv.status || "Unpaid"}
                          onChange={(e) => handleStatusChange(inv.id, e.target.value)}
                        >
                          <option value="Paid">Paid</option>
                          <option value="Unpaid">Unpaid</option>
                          <option value="Advance">Advance</option>
                        </select>
                      </div>
                    </td>
                    <td className="td text-right tabular-nums">{money(inv.subtotal)}</td>
                    <td className="td">
                      <div className="flex justify-end gap-1">
                        <a
                          className="btn-ghost"
                          href={apiUrl(`/invoices/${inv.id}/preview`)}
                          target="_blank"
                          rel="noreferrer"
                          title="Preview invoice"
                          aria-label={`Preview invoice ${inv.invoice_number}`}
                        >
                          {Icon.eye}
                        </a>
                        <button type="button" className="btn-ghost" title="Download PDF" aria-label={`Download PDF for ${inv.invoice_number}`} onClick={() => handleDownloadPdf(inv)}>
                          {Icon.download}
                        </button>
                        <Link className="btn-ghost" to={`/InvoiceEdit/${inv.id}`} title="Edit invoice" aria-label={`Edit invoice ${inv.invoice_number}`}>
                          {Icon.edit}
                        </Link>
                        <button type="button" className="btn-ghost text-red-600 dark:text-red-400" title="Delete invoice" aria-label={`Delete invoice ${inv.invoice_number}`} onClick={() => setPendingDelete(inv)}>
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

        {filtered.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm dark:border-slate-800">
            <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
              <label htmlFor="inv-page-size">Rows</label>
              <select
                id="inv-page-size"
                className="rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
              >
                {PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
              <span>
                {rangeStart}–{Math.min(currentPage * pageSize, filtered.length)} of {filtered.length}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className="btn-secondary px-3 py-1" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
                Previous
              </button>
              <span aria-live="polite">
                Page {currentPage} of {pageCount}
              </span>
              <button type="button" className="btn-secondary px-3 py-1" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete invoice?"
        message={`Invoice ${pendingDelete?.invoice_number || ""} will be permanently deleted. This cannot be undone.`}
        confirmLabel="Delete"
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => !deleting && setPendingDelete(null)}
      />
    </div>
  );
}
