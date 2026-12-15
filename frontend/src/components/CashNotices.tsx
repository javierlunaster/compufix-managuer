import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { useFetch } from "@/lib/useFetch";
import { formatCurrency } from "@/lib/format";
import { PAYMENT_METHOD_LABELS, type CashSummary } from "@/lib/types";

/**
 * Aviso en los formularios de cobro cuando no hay caja abierta. El cobro
 * se guarda igual (en la orden, la venta o la cuenta de cobro), pero no
 * entra a Caja hasta que alguien lo pase desde "Cobros sin caja".
 * `refreshKey` permite volver a consultar después de registrar un cobro.
 */
export function CashClosedNotice({ refreshKey = 0 }: { refreshKey?: number }) {
  const { data } = useFetch(
    () => api.get<{ open: boolean }>("/cash-registers/status"),
    [refreshKey],
  );
  if (!data || data.open) return null;
  return (
    <div className="rounded border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
      No hay caja abierta: este cobro quedará registrado, pero no entrará a Caja.{" "}
      <Link to="/cash" className="underline">
        Abre la caja
      </Link>{" "}
      antes de cobrar, o pásalo después desde Caja → Cobros sin caja.
    </div>
  );
}

/** Mensaje para mostrar después de guardar un cobro que no entró a Caja. */
export const NOT_IN_CASH_MESSAGE =
  "Cobro guardado, pero no entró a Caja porque no hay una caja abierta. Puedes pasarlo después desde Caja → Cobros sin caja.";

export function methodLabel(method: string | null | undefined): string {
  return PAYMENT_METHOD_LABELS[method ?? "CASH"] ?? method ?? "Efectivo";
}

/** Totales de una caja por método de pago. */
export function CashByMethodTable({ summary }: { summary: CashSummary }) {
  if (summary.byMethod.length === 0) return null;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-ink-muted">
          <th className="px-4 py-2">Método</th>
          <th className="px-4 py-2">Ingresos</th>
          <th className="px-4 py-2">Egresos</th>
          <th className="px-4 py-2">Neto</th>
        </tr>
      </thead>
      <tbody>
        {summary.byMethod.map((row) => (
          <tr key={row.method} className="border-b border-border last:border-0">
            <td className="px-4 py-2 text-ink">
              {methodLabel(row.method)}
              {row.method === "CASH" && <span className="ml-2 text-xs text-ink-muted">(va al cajón)</span>}
            </td>
            <td className="px-4 py-2 tabular text-success">{formatCurrency(row.income)}</td>
            <td className="px-4 py-2 tabular text-danger">{formatCurrency(row.expense)}</td>
            <td className="px-4 py-2 tabular text-ink">{formatCurrency(row.net)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
