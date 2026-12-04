import type { MiniSheet } from "@/lib/assessment";

/** Small spreadsheet-style grid shown with a question (column letters + row numbers). */
export function MiniSheetView({ sheet }: { sheet: MiniSheet }) {
  const first = sheet.firstRow ?? 1;
  return (
    <div className="my-3 overflow-x-auto">
      <table className="border-collapse font-mono text-sm" aria-label="Spreadsheet example">
        <thead>
          <tr>
            <th className="w-10 border border-slate-300 bg-slate-100" aria-hidden />
            {sheet.cols.map((c) => (
              <th key={c} scope="col" className="min-w-20 border border-slate-300 bg-slate-100 px-3 py-1 font-medium text-slate-600">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sheet.rows.map((row, r) => (
            <tr key={r}>
              <th scope="row" className="border border-slate-300 bg-slate-100 px-2 py-1 text-center font-medium text-slate-600">
                {first + r}
              </th>
              {sheet.cols.map((c, ci) => {
                const addr = `${c}${first + r}`;
                const hl = sheet.highlight === addr;
                return (
                  <td
                    key={c}
                    className={
                      "border border-slate-300 px-3 py-1 text-slate-900 " +
                      (hl ? "bg-amber-100 outline outline-2 -outline-offset-2 outline-amber-500" : "bg-white")
                    }
                  >
                    {row[ci] ?? ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
