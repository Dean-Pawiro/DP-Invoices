import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import InvoiceForm from "./InvoiceForm";

// react-router-dom v7 is not resolvable by CRA's Jest; the form only needs Link.
jest.mock(
  "react-router-dom",
  () => ({ Link: ({ to, children, ...rest }) => <a href={to} {...rest}>{children}</a> }),
  { virtual: true }
);

jest.mock("../api", () => ({
  __esModule: true,
  default: { get: jest.fn() },
  errorMessage: (err, fallback) => fallback,
}));

jest.mock("./Toast", () => ({
  useToast: () => ({ notify: jest.fn() }),
}));

const API = require("../api").default;

async function setup() {
  API.get.mockResolvedValue({ data: [{ id: 7, contact_person: "Ann", company_name: "Acme" }] });
  const onSubmit = jest.fn().mockResolvedValue();
  render(<InvoiceForm mode="create" initial={{}} submitLabel="Create invoice" onSubmit={onSubmit} cancelTo="/invoices" />);
  await screen.findByRole("option", { name: /Ann/ });
  return { onSubmit };
}

const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Create invoice" }));

test("shows validation errors and does not submit an empty form", async () => {
  const { onSubmit } = await setup();
  submit();
  expect(await screen.findByText("Select a client", { selector: "p" })).toBeInTheDocument();
  expect(screen.getByText("Add a title or description")).toBeInTheDocument();
  expect(onSubmit).not.toHaveBeenCalled();
});

test("updates the line total live and submits a numeric payload", async () => {
  const { onSubmit } = await setup();
  change(/Client/, "7");
  change("Item 1 title", "Work");
  change("Qty", "2");
  change("Unit price", "12.5");
  expect(screen.getAllByText("$25.00").length).toBeGreaterThan(0);

  submit();
  await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  const payload = onSubmit.mock.calls[0][0];
  expect(payload.client_id).toBe("7");
  expect(payload.items).toEqual([{ title: "Work", description: "", quantity: 2, unit_price: 12.5 }]);
});

test("rejects a quantity of zero", async () => {
  const { onSubmit } = await setup();
  change(/Client/, "7");
  change("Item 1 title", "Work");
  change("Qty", "0");
  submit();
  expect(await screen.findByText("Quantity must be greater than 0")).toBeInTheDocument();
  expect(onSubmit).not.toHaveBeenCalled();
});
