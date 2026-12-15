import { csvValue } from "./download";

test("neutralises text that a spreadsheet would run as a formula", () => {
  expect(csvValue("=1+1")).toBe("'=1+1");
  expect(csvValue("  @cmd")).toBe("'  @cmd");
  expect(csvValue("+597 123")).toBe("'+597 123");
});

test("leaves numbers and plain text alone and quotes separators", () => {
  expect(csvValue(-5)).toBe("-5");
  expect(csvValue("Acme NV")).toBe("Acme NV");
  expect(csvValue('a "b", c')).toBe('"a ""b"", c"');
  expect(csvValue(null)).toBe("");
});
