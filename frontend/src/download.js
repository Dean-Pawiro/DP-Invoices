export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export const today = () => new Date().toISOString().split("T")[0];

// Text starting with = + - or @ runs as a formula in Excel, so it gets a leading apostrophe (same rule as the API).
export function csvValue(value) {
  if (value === null || value === undefined) return "";
  let text = String(value);
  // eslint-disable-next-line no-control-regex
  if (typeof value === "string" && /^[\x00-\x20]*[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function downloadCsv(rows, filename) {
  const csv = rows.map((row) => row.map(csvValue).join(",")).join("\r\n");
  // The byte order mark makes Excel read the file as UTF-8.
  downloadBlob(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }), filename);
}

export async function downloadInvoicePdf(API, invoice) {
  const number = invoice.invoice_number || invoice.id;
  let response;
  try {
    response = await API.get(`/api/invoices/${invoice.id}/pdf/${encodeURIComponent(number)}`, { responseType: "blob" });
  } catch (err) {
    // With responseType "blob" the API's JSON error arrives as a blob too.
    let message = err.message;
    if (err.response?.data instanceof Blob) {
      try {
        message = JSON.parse(await err.response.data.text()).error || message;
      } catch {
        /* not JSON: keep the generic message */
      }
    }
    throw new Error(message);
  }
  const name = String(number).replace(/^Invoice-/, "");
  downloadBlob(
    new Blob([response.data], { type: "application/pdf" }),
    `invoice-${name}${invoice.status ? `-${invoice.status}` : ""}.pdf`
  );
}
