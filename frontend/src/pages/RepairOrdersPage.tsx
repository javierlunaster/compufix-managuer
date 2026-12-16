import { useSearchParams, Link } from "react-router-dom";
import { api } from "@/lib/api";
import { useFetch } from "@/lib/useFetch";
import type { Paginated, RepairOrderListItem, RepairStatus } from "@/lib/types";
import { REPAIR_STATUSES, REPAIR_STATUS_LABELS } from "@/lib/types";
import { StatusPill } from "@/components/StatusPill";
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Input,
  Pagination,
  Select,
  Spinner,
} from "@/components/ui";
import { formatCurrency, formatDate } from "@/lib/format";

const PAGE_SIZE = 20;

// Columnas ordenables de la lista — cada una con la dirección que tiene
// más sentido al tocarla por primera vez. "daysInShop" por defecto
// muestra primero el que lleva más días (el que más urge llamar), que en
// términos de fecha de ingreso es el más antiguo primero — justo lo que
// se pidió ("organizar por el más antiguo al más reciente").
type SortColumn =
  | "orderCode"
  | "customer"
  | "device"
  | "technician"
  | "entryDate"
  | "estimatedDeliveryDate"
  | "daysInShop"
  | "status";

const DEFAULT_SORT_DIR: Record<SortColumn, "asc" | "desc"> = {
  orderCode: "asc",
  customer: "asc",
  device: "asc",
  technician: "asc",
  entryDate: "desc",
  estimatedDeliveryDate: "asc",
  daysInShop: "desc",
  status: "asc",
};

export function RepairOrdersPage() {
  const [params, setParams] = useSearchParams();
  const search = params.get("search") ?? "";
  const status = (params.get("status") as RepairStatus | null) ?? "";
  const pendingBalance = params.get("pendingBalance") === "true";
  const page = Number(params.get("page") ?? "1") || 1;
  const sortBy = (params.get("sortBy") as SortColumn | null) ?? "entryDate";
  const sortDir = (params.get("sortDir") as "asc" | "desc" | null) ?? DEFAULT_SORT_DIR.entryDate;

  const { data: result, loading, error } = useFetch(
    () =>
      api.get<Paginated<RepairOrderListItem>>("/repair-orders", {
        search,
        status: status || undefined,
        pendingBalance: pendingBalance || undefined,
        page,
        pageSize: PAGE_SIZE,
        sortBy,
        sortDir,
      }),
    [search, status, pendingBalance, page, sortBy, sortDir],
  );
  const orders = result?.data;

  // Cualquier cambio de filtro vuelve a la página 1 — si no, se puede
  // quedar en una página que ya no existe para el nuevo filtro (ej. estar
  // en la página 5 y luego buscar algo que solo tiene 2 páginas).
  function updateFilter(update: (next: Record<string, string>) => void) {
    setParams((p) => {
      const next = Object.fromEntries(p);
      update(next);
      delete next.page;
      return next;
    });
  }

  // Tocar un encabezado ordenable: si ya era la columna activa, invierte
  // la dirección; si es una columna distinta, usa su dirección por
  // defecto (la que tiene más sentido para esa columna en particular).
  function handleSort(column: SortColumn) {
    updateFilter((next) => {
      next.sortBy = column;
      next.sortDir = sortBy === column ? (sortDir === "asc" ? "desc" : "asc") : DEFAULT_SORT_DIR[column];
    });
  }

  return (
    <div className="max-w-5xl">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-ink">Reparaciones</h1>
          <p className="text-sm text-ink-muted">Escribe un código, cliente o serial para buscar</p>
        </div>
        <Link to="/repair-orders/new">
          <Button variant="primary">+ Recibir equipo</Button>
        </Link>
      </div>

      <div className="mb-4 flex gap-3">
        <Input
          value={search}
          onChange={(e) =>
            updateFilter((next) => {
              next.search = e.target.value;
            })
          }
          placeholder="C11061, nombre del cliente, serial…"
          className="max-w-sm"
        />
        <Select
          value={status}
          onChange={(e) =>
            updateFilter((next) => {
              if (e.target.value) next.status = e.target.value;
              else delete next.status;
            })
          }
          className="max-w-xs"
        >
          <option value="">Todos los estados</option>
          {REPAIR_STATUSES.map((s) => (
            <option key={s} value={s}>
              {REPAIR_STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-sm text-ink-muted">
          <input
            type="checkbox"
            checked={pendingBalance}
            onChange={(e) =>
              updateFilter((next) => {
                if (e.target.checked) next.pendingBalance = "true";
                else delete next.pendingBalance;
              })
            }
          />
          Solo con saldo pendiente
        </label>
      </div>

      <Card>
        {loading && (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        )}
        {error && (
          <div className="p-4">
            <ErrorBanner message={error} />
          </div>
        )}
        {!loading && !error && orders?.length === 0 && (
          <EmptyState title="Sin resultados" description="Ninguna orden coincide con la búsqueda" />
        )}
        {!loading && orders && orders.length > 0 && (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-ink-muted">
                <SortableTh column="orderCode" label="Código" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                <SortableTh column="customer" label="Cliente" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                <SortableTh column="device" label="Equipo" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                <SortableTh column="technician" label="Técnico" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                <SortableTh column="entryDate" label="Ingreso" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                <SortableTh
                  column="estimatedDeliveryDate"
                  label="Entrega estimada"
                  sortBy={sortBy}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
                <SortableTh column="daysInShop" label="Días en taller" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                <SortableTh column="status" label="Estado" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => {
                const unclaimed = isUnclaimedPickup(o);
                return (
                  <tr
                    key={o.id}
                    className={`border-b border-border last:border-0 hover:bg-surface-raised ${
                      unclaimed ? "bg-warning/10" : ""
                    }`}
                  >
                    <td className="px-4 py-3">
                      <Link to={`/repair-orders/${o.id}`} className="font-mono tabular text-accent">
                        {o.orderCode}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-ink">{o.customer.fullName}</td>
                    <td className="px-4 py-3 text-ink-muted">
                      {o.device.model ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">{o.technician?.fullName ?? "—"}</td>
                    <td className="px-4 py-3 tabular text-ink-muted">{formatDate(o.entryDate)}</td>
                    <td className="px-4 py-3 tabular text-ink-muted">
                      {o.estimatedDeliveryDate ? formatDate(o.estimatedDeliveryDate) : "—"}
                    </td>
                    <td className="px-4 py-3 tabular text-ink-muted">{daysInShop(o)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPill status={o.status} />
                        <BalancePill totalValue={o.totalValue} paidAmount={o.paidAmount} />
                        {unclaimed && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-2.5 py-1 font-mono text-xs text-warning">
                            Sin reclamar
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {!loading && result && (
          <Pagination
            page={result.page}
            pageSize={result.pageSize}
            total={result.total}
            onPageChange={(p) =>
              setParams((prev) => ({ ...Object.fromEntries(prev), page: String(p) }))
            }
          />
        )}
      </Card>
    </div>
  );
}

// El equipo deja de "estar en el taller" cuando se entrega o se cancela
// la orden — en esos casos no tiene sentido seguir contando días.
const NOT_IN_SHOP: RepairStatus[] = ["DELIVERED", "CANCELLED"];

function daysInShop(o: RepairOrderListItem): string {
  if (NOT_IN_SHOP.includes(o.status)) return "—";
  const days = Math.floor((Date.now() - new Date(o.entryDate).getTime()) / 86_400_000);
  return `${Math.max(days, 0)} d`;
}

// Mismo umbral que ya usa FollowUpsService para el recordatorio automático
// de recogida (3 días listo sin que lo reclamen) — así la fila se resalta
// justo cuando el cliente ya recibió ese aviso y sigue sin pasar.
const UNCLAIMED_PICKUP_DAYS = 3;

function isUnclaimedPickup(o: RepairOrderListItem): boolean {
  if (o.status !== "READY_FOR_PICKUP" || !o.readyForPickupSince) return false;
  const days = (Date.now() - new Date(o.readyForPickupSince).getTime()) / 86_400_000;
  return days >= UNCLAIMED_PICKUP_DAYS;
}

/**
 * Aviso rápido de saldo pendiente junto al estado — antes había que entrar
 * a cada orden para saber si ya estaba paga. Solo se muestra cuando hay
 * saldo real (evita ruido en las que ya están saldadas o entregadas).
 */
function BalancePill({ totalValue, paidAmount }: { totalValue: string; paidAmount: string }) {
  const balance = Number(totalValue) - Number(paidAmount);
  if (balance <= 0) return null;

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-danger/40 bg-danger/10 px-2.5 py-1 font-mono text-xs text-danger">
      Saldo {formatCurrency(balance)}
    </span>
  );
}

/** Encabezado clicable con flecha que indica la columna y dirección activas. */
function SortableTh({
  column,
  label,
  sortBy,
  sortDir,
  onSort,
}: {
  column: SortColumn;
  label: string;
  sortBy: SortColumn;
  sortDir: "asc" | "desc";
  onSort: (column: SortColumn) => void;
}) {
  const active = sortBy === column;
  return (
    <th className="px-4 py-2">
      <button
        type="button"
        onClick={() => onSort(column)}
        className={`flex items-center gap-1 hover:text-ink ${active ? "text-ink" : ""}`}
      >
        {label}
        <span className="text-[10px]">{active ? (sortDir === "asc" ? "▲" : "▼") : ""}</span>
      </button>
    </th>
  );
}
