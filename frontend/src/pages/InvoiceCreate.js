import React from "react";
import { useNavigate } from "react-router-dom";
import API from "../api";
import InvoiceForm from "../components/InvoiceForm";
import { useToast } from "../components/Toast";
import { PageHeader } from "../components/ui";

export default function InvoiceCreate() {
  const navigate = useNavigate();
  const { notify } = useToast();

  const handleSubmit = async (payload) => {
    const res = await API.post("/api/invoices", payload);
    notify(`Invoice ${res.data.invoice_number} created`);
    navigate(`/invoice/${res.data.invoice_id}/preview`);
  };

  return (
    <div>
      <PageHeader title="New invoice" subtitle="Fill in the details; totals update as you type." />
      <InvoiceForm mode="create" initial={{}} submitLabel="Create invoice" onSubmit={handleSubmit} cancelTo="/invoices" />
    </div>
  );
}
