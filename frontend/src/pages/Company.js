import React, { useEffect, useState } from "react";
import API, { errorMessage } from "../api";
import { useToast } from "../components/Toast";
import { Field, PageHeader, Skeleton } from "../components/ui";

const EMPTY = { name: "", address: "", email: "", phone: "", bank_info_1: "", bank_info_2: "" };

export default function Company() {
  const { notify } = useToast();
  const [company, setCompany] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    API.get("/api/company")
      .then((res) => setCompany({ ...EMPTY, ...(res.data || {}) }))
      .catch((err) => notify(errorMessage(err, "Failed to load company details"), "error"))
      .finally(() => setLoading(false));
  }, [notify]);

  const setField = (name) => (event) => setCompany((current) => ({ ...current, [name]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      setSaving(true);
      await API.post("/api/company", company);
      notify("Company details saved");
    } catch (err) {
      notify(errorMessage(err, "Failed to save company details"), "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div>
        <PageHeader title="Company" subtitle="Shown on your invoices." />
        <div className="card space-y-4 p-6">
          {[0, 1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-10 w-full" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      <PageHeader title="Company" subtitle="These details appear on every invoice you create.">
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? "Saving..." : "Save changes"}
        </button>
      </PageHeader>

      <div className="space-y-6">
        <section className="card p-6" aria-labelledby="co-info">
          <h2 id="co-info" className="mb-4 font-semibold">
            Company information
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" htmlFor="co-name">
              <input id="co-name" className="field" value={company.name || ""} onChange={setField("name")} />
            </Field>
            <Field label="Email" htmlFor="co-email">
              <input id="co-email" type="email" className="field" value={company.email || ""} onChange={setField("email")} />
            </Field>
            <Field label="Phone" htmlFor="co-phone">
              <input id="co-phone" className="field" value={company.phone || ""} onChange={setField("phone")} />
            </Field>
            <Field label="Address" htmlFor="co-address">
              <input id="co-address" className="field" value={company.address || ""} onChange={setField("address")} />
            </Field>
          </div>
        </section>

        <section className="card p-6" aria-labelledby="co-bank">
          <h2 id="co-bank" className="mb-4 font-semibold">
            Bank details
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Bank info 1" htmlFor="co-bank1">
              <textarea
                id="co-bank1"
                className="field"
                rows={5}
                placeholder="Bank name, account number, etc."
                value={company.bank_info_1 || ""}
                onChange={setField("bank_info_1")}
              />
            </Field>
            <Field label="Bank info 2" htmlFor="co-bank2">
              <textarea
                id="co-bank2"
                className="field"
                rows={5}
                placeholder="Additional bank details, SWIFT code, etc."
                value={company.bank_info_2 || ""}
                onChange={setField("bank_info_2")}
              />
            </Field>
          </div>
        </section>
      </div>
    </form>
  );
}
