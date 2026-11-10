import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import API, { errorMessage } from "../api";
import { useToast } from "./Toast";
import { Alert, Field, Icon, money } from "./ui";

let nextKey = 1;
const blankItem = () => ({ key: nextKey++, title: "", description: "", quantity: "1", unit_price: "0" });

const toNumber = (value) => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
};

const lineTotal = (item) => Math.round(toNumber(item.quantity) * Math.round(toNumber(item.unit_price) * 100)) / 100;

export function itemsFromInvoice(items) {
  if (!items || items.length === 0) return [blankItem()];
  return items.map((item) => ({
    key: nextKey++,
    title: item.title || "",
    description: item.description || "",
    quantity: String(item.quantity ?? 1),
    unit_price: String(item.unit_price ?? 0),
  }));
}

/**
 * Shared create/edit invoice form with an inline line-item editor and live totals.
 * `initial` may carry: client_id, project, notes, status, advance_required, invoice_number, invoice_date, items.
 */
export default function InvoiceForm({ mode, initial, submitLabel, onSubmit, cancelTo }) {
  const { notify } = useToast();
  const [clients, setClients] = useState([]);
  const [clientId, setClientId] = useState(initial.client_id ? String(initial.client_id) : "");
  const [project, setProject] = useState(initial.project || "");
  const [notes, setNotes] = useState(initial.notes || "");
  const [advanceRequired, setAdvanceRequired] = useState(initial.advance_required ?? true);
  const [status, setStatus] = useState(initial.status || "Unpaid");
  const [invoiceNumber, setInvoiceNumber] = useState(initial.invoice_number || "");
  const [invoiceDate, setInvoiceDate] = useState(initial.invoice_date || "");
  const [items, setItems] = useState(initial.items || [blankItem()]);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const lastAdded = useRef(null);
  const isEdit = mode === "edit";

  useEffect(() => {
    API.get("/api/clients")
      .then((res) => setClients(res.data))
      .catch((err) => notify(errorMessage(err, "Failed to load clients"), "error"));
  }, [notify]);

  useEffect(() => {
    if (lastAdded.current) {
      lastAdded.current.focus();
      lastAdded.current = null;
    }
  }, [items.length]);

  const updateItem = (key, field, value) =>
    setItems((list) => list.map((item) => (item.key === key ? { ...item, [field]: value } : item)));

  const addItem = () => {
    setItems((list) => [...list, blankItem()]);
    lastAdded.current = true;
  };

  const removeItem = (key) => {
    if (items.length === 1) {
      notify("An invoice must have at least one item", "error");
      return;
    }
    setItems((list) => list.filter((item) => item.key !== key));
  };

  const subtotal = items.reduce((sum, item) => sum + lineTotal(item), 0);
  const advance = Math.ceil(Math.round(subtotal * 100) / 2) / 100;

  const validate = () => {
    const found = { items: {} };
    if (!clientId) found.client = "Select a client";
    items.forEach((item) => {
      const problems = [];
      if (!item.title.trim() && !item.description.trim()) problems.push("Add a title or description");
      if (!(toNumber(item.quantity) > 0)) problems.push("Quantity must be greater than 0");
      if (toNumber(item.unit_price) < 0) problems.push("Price cannot be negative");
      if (problems.length) found.items[item.key] = problems.join(". ");
    });
    if (isEdit && !invoiceNumber.trim()) found.number = "Invoice number is required";
    if (isEdit && !invoiceDate) found.date = "Invoice date is required";
    setErrors(found);
    return !found.client && !found.number && !found.date && Object.keys(found.items).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError("");
    if (!validate()) {
      setFormError("Please fix the highlighted fields.");
      return;
    }
    const payload = {
      client_id: clientId,
      project,
      notes,
      advance_required: advanceRequired,
      items: items.map((item) => ({
        title: item.title,
        description: item.description,
        quantity: toNumber(item.quantity),
        unit_price: toNumber(item.unit_price),
      })),
    };
    if (isEdit) {
      payload.invoice_number = invoiceNumber;
      payload.invoice_date = invoiceDate;
      payload.status = status;
    } else {
      payload.status = "Unpaid";
      payload.created_at = new Date().toISOString();
    }
    try {
      setSubmitting(true);
      await onSubmit(payload);
    } catch (err) {
      setFormError(errorMessage(err, "Failed to save invoice"));
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {formError && <Alert>{formError}</Alert>}

      <section className="card grid gap-4 p-6 sm:grid-cols-2" aria-label="Invoice details">
        <Field label="Client *" htmlFor="inv-client" error={errors.client}>
          <select id="inv-client" className={`field ${errors.client ? "field-error" : ""}`} value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">Select a client</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.contact_person}
                {c.company_name ? ` — ${c.company_name}` : ""}
              </option>
            ))}
          </select>
          {clients.length === 0 && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              No clients yet. <Link className="text-brand-600 underline dark:text-brand-400" to="/clients">Add one first</Link>.
            </p>
          )}
        </Field>
        <Field label="Project" htmlFor="inv-project">
          <input id="inv-project" className="field" value={project} onChange={(e) => setProject(e.target.value)} placeholder="Project name" />
        </Field>
        {isEdit && (
          <>
            <Field label="Invoice number *" htmlFor="inv-number" error={errors.number}>
              <input id="inv-number" className={`field ${errors.number ? "field-error" : ""}`} value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} />
            </Field>
            <Field label="Invoice date *" htmlFor="inv-date" error={errors.date}>
              <input id="inv-date" type="date" className={`field ${errors.date ? "field-error" : ""}`} value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
            </Field>
            <Field label="Status" htmlFor="inv-status">
              <select id="inv-status" className="field" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="Paid">Paid</option>
                <option value="Unpaid">Unpaid</option>
                <option value="Advance">Advance</option>
              </select>
            </Field>
          </>
        )}
      </section>

      <section className="card p-6" aria-label="Line items">
        <h2 className="mb-4 font-semibold">Items</h2>
        <ul className="space-y-4">
          {items.map((item, index) => {
            const problem = errors.items?.[item.key];
            return (
              <li key={item.key} className={`rounded-lg border p-4 ${problem ? "border-red-500" : "border-slate-200 dark:border-slate-800"}`}>
                <div className="grid gap-3 md:grid-cols-12">
                  <div className="md:col-span-6">
                    <label className="label" htmlFor={`item-title-${item.key}`}>
                      Item {index + 1} title
                    </label>
                    <input
                      id={`item-title-${item.key}`}
                      ref={(el) => {
                        if (el && lastAdded.current === true && index === items.length - 1) lastAdded.current = el;
                      }}
                      className="field"
                      value={item.title}
                      onChange={(e) => updateItem(item.key, "title", e.target.value)}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="label" htmlFor={`item-qty-${item.key}`}>
                      Qty
                    </label>
                    <input
                      id={`item-qty-${item.key}`}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      className="field"
                      value={item.quantity}
                      onChange={(e) => updateItem(item.key, "quantity", e.target.value)}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="label" htmlFor={`item-price-${item.key}`}>
                      Unit price
                    </label>
                    <input
                      id={`item-price-${item.key}`}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      className="field"
                      value={item.unit_price}
                      onChange={(e) => updateItem(item.key, "unit_price", e.target.value)}
                    />
                  </div>
                  <div className="flex items-end justify-between gap-2 md:col-span-2">
                    <div>
                      <div className="label">Total</div>
                      <div className="py-2 text-sm font-semibold tabular-nums">{money(lineTotal(item))}</div>
                    </div>
                    <button
                      type="button"
                      className="btn-ghost mb-0.5 text-red-600 dark:text-red-400"
                      onClick={() => removeItem(item.key)}
                      aria-label={`Remove item ${index + 1}`}
                      title="Remove item"
                    >
                      {Icon.trash}
                    </button>
                  </div>
                  <div className="md:col-span-12">
                    <label className="label" htmlFor={`item-desc-${item.key}`}>
                      Description
                    </label>
                    <textarea
                      id={`item-desc-${item.key}`}
                      className="field"
                      rows={2}
                      value={item.description}
                      onChange={(e) => updateItem(item.key, "description", e.target.value)}
                    />
                  </div>
                </div>
                {problem && (
                  <p className="mt-2 text-xs text-red-600 dark:text-red-400" role="alert">
                    {problem}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <button type="button" className="btn-secondary mt-4" onClick={addItem}>
          + Add item
        </button>
      </section>

      <section className="card grid gap-6 p-6 md:grid-cols-2" aria-label="Notes and totals">
        <div className="space-y-4">
          <Field label="Notes" htmlFor="inv-notes">
            <textarea id="inv-notes" className="field" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-brand-600" checked={advanceRequired} onChange={(e) => setAdvanceRequired(e.target.checked)} />
            Require 50% advance deposit
          </label>
        </div>
        <dl className="space-y-2 self-start rounded-lg bg-slate-50 p-4 dark:bg-slate-800">
          <div className="flex justify-between text-sm">
            <dt className="text-slate-500 dark:text-slate-400">Items</dt>
            <dd>{items.length}</dd>
          </div>
          {advanceRequired && (
            <div className="flex justify-between text-sm">
              <dt className="text-slate-500 dark:text-slate-400">Advance deposit (50%)</dt>
              <dd className="tabular-nums">{money(advance)}</dd>
            </div>
          )}
          <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-bold dark:border-slate-700">
            <dt>Total</dt>
            <dd className="tabular-nums" aria-live="polite">
              {money(subtotal)}
            </dd>
          </div>
        </dl>
      </section>

      <div className="flex flex-wrap justify-end gap-2">
        <Link to={cancelTo} className="btn-secondary">
          Cancel
        </Link>
        <button type="submit" className="btn-primary" disabled={submitting}>
          {submitting ? "Saving..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
