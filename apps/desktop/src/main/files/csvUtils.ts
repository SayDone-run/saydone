/**
 * Pure TypeScript RFC 4180 CSV parser and serializer (UTF-8 / Cyrillic safe).
 */
export function parseCsv(text: string, delimiter = ","): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      if (clean[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

export function serializeCsv(rows: Array<Array<string | number | boolean | null | undefined>>, delimiter = ","): string {
  return (
    rows
      .map((row) =>
        row
          .map((cell) => {
            const s = cell === null || cell === undefined ? "" : String(cell);
            if (s.includes(delimiter) || s.includes('"') || s.includes("\n") || s.includes("\r")) {
              return `"${s.replace(/"/g, '""')}"`;
            }
            return s;
          })
          .join(delimiter),
      )
      .join("\n") + "\n"
  );
}
