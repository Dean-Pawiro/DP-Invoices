import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import API, { errorMessage } from "../api";
import InvoiceForm, { itemsFromInvoice } from "../components/InvoiceForm";
import { useToast } from "../components/Toast";
import { Alert, PageHeader, Skeleton } from "../components/ui";

export default function InvoiceEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setInvoice(null);
    API.get(`/api/invoices/${id}`)
      .then((res) => setInvoice(res.data))
      .catch((err) => setError(errorMessage(err, "Failed to load invoice")));
  }, [id]);

  const handleSubmit = async (payload) => {
    await API.put(`/api/invoices/${id}`, payload);
    notify("Invoice updated");
    navigate("/invoices");
  };

  if (error) {
    return (
      <div className="space-y-4">
        <Alert>{error}</Alert>
        <Link to="/invoices" className="btn-secondary">
          Back to invoices
        </Link>
      </div>
    );
  }

  if (!invoice) {
    return (
      <div role="status" aria-label="Loading invoice">
        <Skeleton className="mb-6 h-8 w-64" />
        <Skeleton className="mb-4 h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div>
      <PageHeader title={`Edit invoice ${invoice.invoice_number || ""}`}>
        <Link to={`/invoice/${id}/preview`} className="btn-secondary">
          Preview
        </Link>
      </PageHeader>
      <InvoiceForm
        mode="edit"
        initial={{
          client_id: invoice.client_id,
          project: invoice.project,
          notes: invoice.notes,
          status: invoice.status,
          advance_required:
            invoice.advance_required === undefined || invoice.advance_required === null
              ? true
              : Boolean(invoice.advance_required),
          invoice_number: invoice.invoice_number,
          invoice_date: invoice.invoice_date,
          items: itemsFromInvoice(invoice.items),
        }}
        submitLabel="Save changes"
        onSubmit={handleSubmit}
        cancelTo="/invoices"
      />
    </div>
  );
}
