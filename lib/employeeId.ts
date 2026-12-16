/** The company employee ID for a CSV cell, or "Not added". Never the database id. */
export function employeeIdForCsv(code: string | null | undefined): string {
  const id = code?.trim();
  if (!id) return "Not added";
  // Excel turns 0012 into 12, 12-05 into a date, 12E5 into 1200000 and long numbers into 1.23E+15.
  // Written as ="0012" it keeps the ID exactly as HR typed it.
  const excelWouldChangeIt =
    /^0\d/.test(id) || /^\d+e\d+$/i.test(id) || /^\d{12,}$/.test(id) ||
    /^\d+([-/ .]\d+)+$/.test(id) || /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-/ .]?\d+$/i.test(id);
  return excelWouldChangeIt ? `="${id}"` : id;
}

/** Added to the export message so HR knows which profiles still need an ID. */
export function missingEmployeeIdNote(count: number): string {
  if (count === 0) return "";
  return ` ${count} without an Employee ID. Add it in Employee Profiles.`;
}
