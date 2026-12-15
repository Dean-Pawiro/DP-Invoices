import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import API, { errorMessage } from "../api";
import { Alert, EmptyState, Icon, InvoiceTotal, Skeleton, StatusBadge, PageHeader, money } from "../components/ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Mirrors the API: Paid = full amount, Advance = half rounded up to the cent, Unpaid and Canceled = nothing.
function paidAmount(invoice) {
  const cents = Math.round((Number(invoice.subtotal) || 0) * 100);
  if (invoice.status === "Paid") return cents / 100;
  if (invoice.status === "Advance") return Math.ceil(cents / 2) / 100;
  return 0;
}

function monthlyRevenue(invoices) {
  const now = new Date();
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, label: MONTHS[d.getMonth()], total: 0 });
  }
  for (const invoice of invoices) {
    const bucket = months.find((m) => m.key === String(invoice.invoice_date || "").slice(0, 7));
    if (bucket) bucket.total += paidAmount(invoice);
  }
  return months;
}

function RevenueChart({ months }) {
  const max = Math.max(...months.map((m) => m.total), 1);
  const hasData = months.some((m) => m.total > 0);
  if (!hasData) {
    return <EmptyState title="No revenue yet" message="Paid and advance payments from the last 12 months appear here" />;
  }
  return (
    <div>
      <div className="flex h-64 items-end gap-1.5 sm:gap-2" role="img" aria-label="Revenue per month for the last 12 months">
        {months.map((m, index) => (
          <div key={m.key} className="group relative flex h-full flex-1 flex-col justify-end">
            <div
              className={`w-full rounded-t transition-colors ${
                index === months.length - 1
                  ? "bg-brand-600 group-hover:bg-brand-500 dark:bg-brand-500 dark:group-hover:bg-brand-400"
                  : "bg-slate-300 group-hover:bg-slate-400 dark:bg-slate-700 dark:group-hover:bg-slate-600"
              }`}
              style={{ height: `${Math.max((m.total / max) * 100, m.total > 0 ? 2 : 0)}%` }}
              title={`${m.label}: ${money(m.total)}`}
            />
            <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-slate-900 px-2 py-0.5 text-xs text-white group-hover:block dark:bg-slate-700">
              {money(m.total)}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-1.5 sm:gap-2" aria-hidden="true">
        {months.map((m) => (
          <span key={m.key} className="flex-1 text-center text-[11px] text-slate-500 dark:text-slate-400 sm:text-xs">
            {m.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function Kpi({ label, value, hint, loading }) {
  return (
    <div className="card p-5">
      <div className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</div>
      {loading ? <Skeleton className="mt-2 h-8 w-28" /> : <div className="mt-1 text-2xl font-medium tabular-nums">{value}</div>}
      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</div>
    </div>
  );
}

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [rates, setRates] = useState(null);
  const [ratesLoading, setRatesLoading] = useState(false);
  const [ratesError, setRatesError] = useState("");

  const fetchRates = async () => {
    try {
      setRatesLoading(true);
      const response = await API.get("/api/rates/cme");
      setRates(response.data);
      localStorage.setItem("cmeRatesCache", JSON.stringify({ ...response.data, fetchedOn: new Date().toDateString() }));
      setRatesError("");
    } catch (err) {
      setRatesError(errorMessage(err, "Failed to load daily currency rate"));
    } finally {
      setRatesLoading(false);
    }
  };

  useEffect(() => {
    Promise.all([API.get("/api/invoices/stats/overview"), API.get("/api/invoices")])
      .then(([statsRes, invoicesRes]) => {
        setStats(statsRes.data);
        setInvoices(invoicesRes.data);
      })
      .catch((err) => setError(errorMessage(err, "Failed to load dashboard data")))
      .finally(() => setLoading(false));

    let cached = null;
    try {
      cached = JSON.parse(localStorage.getItem("cmeRatesCache") || "null");
      if (cached?.usd && cached?.eur) setRates(cached);
    } catch {
      localStorage.removeItem("cmeRatesCache");
    }
    // Rates are published daily, so a cached rate is only good for the day it was fetched.
    if (cached?.fetchedOn !== new Date().toDateString()) fetchRates();
  }, []);

  const months = useMemo(() => monthlyRevenue(invoices), [invoices]);
  const advanceCount = invoices.filter((i) => i.status === "Advance").length;
  const unpaidOnly = invoices.filter((i) => i.status === "Unpaid").length;
  const recent = useMemo(
    () =>
      [...invoices]
        .sort((a, b) => String(b.invoice_date).localeCompare(String(a.invoice_date)) || b.id - a.id)
        .slice(0, 5),
    [invoices]
  );

  return (
    <div>
      <PageHeader title="Dashboard" subtitle="Payments received and still to come">
        <Link to="/invoice/create" className="btn-primary">
          {Icon.plus}
          New invoice
        </Link>
      </PageHeader>

      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Total revenue" value={money(stats?.total_revenue)} hint="Payments received" loading={loading} />
        <Kpi label="Outstanding" value={money(stats?.outstanding_amount)} hint="Awaiting payment" loading={loading} />
        <Kpi label="Unpaid invoices" value={unpaidOnly} hint="Nothing paid yet" loading={loading} />
        <Kpi label="Advance invoices" value={advanceCount} hint="50% deposit received" loading={loading} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-2" aria-labelledby="rev-title">
          <h2 id="rev-title" className="mb-4 font-medium">
            Revenue, last 12 months
          </h2>
          {loading ? <Skeleton className="h-64 w-full" /> : <RevenueChart months={months} />}
        </section>

        <section className="card p-5" aria-labelledby="fx-title">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="fx-title" className="font-medium">
              Daily rate (CME)
            </h2>
            <button type="button" className="btn-secondary px-3 py-1 text-xs" onClick={fetchRates} disabled={ratesLoading}>
              {ratesLoading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
          {ratesError ? (
            <p className="text-sm text-red-600 dark:text-red-400" role="alert">
              {ratesError}
            </p>
          ) : !rates && !ratesLoading ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">No rates loaded yet</p>
          ) : (
            <dl className="space-y-3">
              {[
                ["USD", rates?.usd],
                ["EUR", rates?.eur],
              ].map(([code, value]) => (
                <div key={code} className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3 dark:bg-slate-800">
                  <dt className="font-medium">{code}</dt>
                  <dd className="text-sm tabular-nums">{!rates ? "…" : `${value} SRD`}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      </div>

      <section className="card mt-6" aria-labelledby="recent-title">
        <div className="flex items-center justify-between px-5 pt-5">
          <h2 id="recent-title" className="font-medium">
            Recent invoices
          </h2>
          <Link to="/invoices" className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">
            View all
          </Link>
        </div>
        {loading ? (
          <div className="space-y-2 p-5">
            {[0, 1, 2].map((n) => (
              <Skeleton key={n} className="h-10 w-full" />
            ))}
          </div>
        ) : recent.length === 0 ? (
          <EmptyState title="No invoices yet" message="Your latest invoices appear here">
            <Link to="/invoice/create" className="btn-primary">
              Create invoice
            </Link>
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="mt-2 w-full">
              <thead>
                <tr>
                  <th className="th">Invoice</th>
                  <th className="th">Client</th>
                  <th className="th hidden sm:table-cell">Date</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recent.map((inv) => (
                  <tr key={inv.id}>
                    <td className="td font-medium">
                      <Link to={`/InvoiceEdit/${inv.id}`} className="hover:underline">
                        {inv.invoice_number || `#${inv.id}`}
                      </Link>
                    </td>
                    <td className="td">{inv.contact_person || "—"}</td>
                    <td className="td hidden sm:table-cell">{inv.invoice_date}</td>
                    <td className="td">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="td text-right tabular-nums"><InvoiceTotal invoice={inv} /></td>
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
