import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import API, { apiUrl, errorMessage } from "../api";
import { useToast } from "../components/Toast";
import { Alert, PageHeader, Skeleton, StatusBadge } from "../components/ui";

export default function InvoicePreview() {
  const { id } = useParams();
  const { notify } = useToast();
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState("");
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    API.get(`/api/invoices/${id}`)
      .then((res) => setInvoice(res.data))
      .catch((err) => setError(errorMessage(err, "Failed to load invoice")));
  }, [id]);

  const downloadPdf = async () => {
    try {
      setDownloading(true);
      const response = await API.get(`/api/invoices/${id}/pdf/${encodeURIComponent(invoice.invoice_number || id)}`, {
        responseType: "blob",
      });
      const url = URL.createObjectURL(new Blob([response.data], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      const clean = String(invoice.invoice_number || id).replace(/^Invoice-/, "");
      link.download = `invoice-${clean}${invoice.status ? `-${invoice.status}` : ""}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      notify("Failed to download PDF", "error");
    } finally {
      setDownloading(false);
    }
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

  return (
    <div>
      <PageHeader title={invoice ? `Invoice ${invoice.invoice_number}` : "Invoice"} subtitle={invoice ? invoice.project : ""}>
        {invoice && <StatusBadge status={invoice.status} />}
        <Link to="/invoices" className="btn-secondary">
          All invoices
        </Link>
        <Link to={`/InvoiceEdit/${id}`} className="btn-secondary">
          Edit
        </Link>
        <a className="btn-secondary" href={apiUrl(`/invoices/${id}/preview`)} target="_blank" rel="noreferrer">
          Open / print
        </a>
        <button type="button" className="btn-primary" onClick={downloadPdf} disabled={!invoice || downloading}>
          {downloading ? "Preparing..." : "Download PDF"}
        </button>
      </PageHeader>

      <div className="card relative overflow-hidden">
        {!frameLoaded && <Skeleton className="absolute inset-0 rounded-none" />}
        <iframe
          title="Invoice preview"
          src={apiUrl(`/invoices/${id}/preview`)}
          onLoad={() => setFrameLoaded(true)}
          className="h-[80vh] w-full bg-white"
        />
      </div>
    </div>
  );
}
