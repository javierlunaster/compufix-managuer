import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/lib/api";
import { useFetch } from "@/lib/useFetch";
import type {
  ProductTurnoverTrendPoint,
  TurnoverClassification,
  TurnoverGroupRow,
  TurnoverReport,
  TurnoverRow,
} from "@/lib/types";
import { TURNOVER_CLASSIFICATION_LABELS } from "@/lib/types";
import { Card, CardHeader, EmptyState, ErrorBanner, Select, Spinner } from "@/components/ui";
import { DownloadPdfButton } from "@/components/DownloadPdfButton";
import { formatCurrency, formatMonthLabel } from "@/lib/format";

const CLASSIFICATION_COLOR: Record<TurnoverClassification, string> = {
  ALTA: "text-success",
  MEDIA: "text-info",
  BAJA: "text-warning",
  SIN_MOVIMIENTO: "text-ink-muted",
};

type View = "products" | "category" | "brand";

const VIEW_LABELS: Record<View, string> = {
  products: "Productos",
  category: "Categorías",
  brand: "Marcas",
};

/**
 * Qué productos se mueven más (ventas + usados en reparaciones + usados
 * en servicios externos) en el periodo elegido, para priorizar qué
 * reabastecer primero, cuánto pedir y detectar stock "muerto" con dinero
 * inmovilizado — ver TurnoverReportService en el backend. La
 * clasificación Alta/Media/Baja es relativa al propio catálogo, no un
 * umbral fijo.
 */
export function InventoryTurnoverPage() {
  const [days, setDays] = useState(90);
  const [filter, setFilter] = useState<"ALL" | TurnoverClassification>("ALL");
  const [view, setView] = useState<View>("products");
  const [expandedProductId, setExpandedProductId] = useState<number | null>(null);

  const { data, loading, error } = useFetch(
    () => api.get<TurnoverReport>("/products/turnover-report", { days }),
    [days],
  );

  function toggleFilter(value: TurnoverClassification) {
    setFilter((current) => (current === value ? "ALL" : value));
  }

  function toggleExpanded(productId: number) {
    setExpandedProductId((current) => (current === productId ? null : productId));
  }

  const rows: TurnoverRow[] =
    data?.products.filter((r) => filter === "ALL" || r.classification === filter) ?? [];

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/inventory" className="text-xs text-ink-muted hover:text-accent">
            ← Volver a Inventario
          </Link>
          <h1 className="mt-1 text-xl font-semibold text-ink">Rotación de inventario</h1>
          <p className="text-sm text-ink-muted">
            Qué productos se mueven más, para priorizar compras y detectar stock inmovilizado
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={String(days)} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={30}>Últimos 30 días</option>
            <option value={90}>Últimos 90 días</option>
            <option value={365}>Último año</option>
          </Select>
          <DownloadPdfButton
            path={`/products/turnover-report/export?days=${days}`}
            filename="rotacion-inventario.xlsx"
            label="Descargar Excel"
          />
        </div>
      </div>

      {loading && (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      )}
      {error && <ErrorBanner message={error} />}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Kpi
              label="Alta rotación"
              value={String(data.summary.alta)}
              tone="success"
              active={filter === "ALTA"}
              onClick={() => toggleFilter("ALTA")}
            />
            <Kpi
              label="Rotación media"
              value={String(data.summary.media)}
              active={filter === "MEDIA"}
              onClick={() => toggleFilter("MEDIA")}
            />
            <Kpi
              label="Baja rotación"
              value={String(data.summary.baja)}
              tone="warning"
              active={filter === "BAJA"}
              onClick={() => toggleFilter("BAJA")}
            />
            <Kpi
              label="Sin movimiento"
              value={String(data.summary.sinMovimiento)}
              active={filter === "SIN_MOVIMIENTO"}
              onClick={() => toggleFilter("SIN_MOVIMIENTO")}
            />
            <Kpi
              label="Valor inmovilizado"
              value={formatCurrency(data.summary.valorInmovilizado)}
              tone="danger"
            />
          </div>

          <div className="flex gap-1 rounded-lg border border-border p-1 w-fit">
            {(["products", "category", "brand"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  view === v ? "bg-accent text-white" : "text-ink-muted hover:text-ink"
                }`}
              >
                {VIEW_LABELS[v]}
              </button>
            ))}
          </div>

          {view === "products" && (
            <>
              <Card>
                <CardHeader
                  title="Top 10 productos más rotados"
                  subtitle={`Unidades movidas en los últimos ${days} días`}
                />
                <div className="h-72 p-4">
                  {data.top.length === 0 ? (
                    <EmptyState title="Sin movimientos en este periodo" />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.top} layout="vertical" margin={{ left: 16 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis
                          type="number"
                          stroke="var(--text-muted)"
                          fontSize={12}
                          allowDecimals={false}
                        />
                        <YAxis
                          dataKey="description"
                          type="category"
                          stroke="var(--text-muted)"
                          fontSize={11}
                          width={170}
                        />
                        <Tooltip
                          contentStyle={{
                            background: "var(--surface-raised)",
                            border: "1px solid var(--border)",
                          }}
                        />
                        <Bar dataKey="unitsOut" name="Unidades" fill="var(--accent)" radius={[0, 3, 3, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </Card>

              <Card>
                <CardHeader
                  title="Detalle por producto"
                  subtitle={filter === "ALL" ? "Todos" : TURNOVER_CLASSIFICATION_LABELS[filter]}
                  action={
                    filter !== "ALL" ? (
                      <button
                        type="button"
                        className="text-xs text-accent hover:underline"
                        onClick={() => setFilter("ALL")}
                      >
                        Quitar filtro
                      </button>
                    ) : undefined
                  }
                />
                {rows.length === 0 ? (
                  <EmptyState title="Sin productos en esta categoría" />
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-ink-muted">
                        <th className="px-4 py-2">Producto</th>
                        <th className="px-4 py-2">Stock</th>
                        <th className="px-4 py-2">Movidas</th>
                        <th className="px-4 py-2">Sugerido pedir</th>
                        <th className="px-4 py-2">Días de stock</th>
                        <th className="px-4 py-2">Rotación</th>
                        <th className="px-4 py-2">Prioridad</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <Fragment key={r.productId}>
                          <tr className="border-b border-border last:border-0">
                            <td className="px-4 py-2">
                              <button
                                type="button"
                                onClick={() => toggleExpanded(r.productId)}
                                className="mr-1 text-ink-muted hover:text-accent"
                                title="Ver tendencia mensual"
                              >
                                {expandedProductId === r.productId ? "▾" : "▸"}
                              </button>
                              <Link to={`/inventory/${r.productId}`} className="text-ink hover:text-accent">
                                {r.description}
                              </Link>
                              <div className="ml-4 text-xs text-ink-muted">
                                {r.sku}
                                {r.brand ? ` · ${r.brand}` : ""}
                              </div>
                            </td>
                            <td className="px-4 py-2 tabular text-ink-muted">
                              {r.stock} / mín. {r.minStock}
                            </td>
                            <td className="px-4 py-2 tabular text-ink">{r.unitsOut}</td>
                            <td className="px-4 py-2 tabular text-ink">
                              {r.suggestedOrderQty === null
                                ? "—"
                                : r.suggestedOrderQty === 0
                                  ? "No hace falta"
                                  : `${r.suggestedOrderQty} unid.`}
                            </td>
                            <td className="px-4 py-2 tabular text-ink-muted">
                              {r.daysOfStockRemaining === null ? "—" : `${r.daysOfStockRemaining} días`}
                            </td>
                            <td className={`px-4 py-2 text-xs ${CLASSIFICATION_COLOR[r.classification]}`}>
                              {TURNOVER_CLASSIFICATION_LABELS[r.classification]}
                            </td>
                            <td className="px-4 py-2 text-xs">
                              {r.priority === "REABASTECER" && (
                                <span className="text-danger">Reabastecer pronto</span>
                              )}
                              {r.priority === "REVISAR_SIN_MOVIMIENTO" && (
                                <span className="text-warning">
                                  Revisar — inmoviliza {formatCurrency(r.inventoryValue)}
                                </span>
                              )}
                              {!r.priority && "—"}
                            </td>
                          </tr>
                          {expandedProductId === r.productId && (
                            <ProductTrendRow productId={r.productId} />
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                )}
              </Card>
            </>
          )}

          {(view === "category" || view === "brand") && (
            <GroupBreakdown
              title={view === "category" ? "Rotación por categoría" : "Rotación por marca"}
              rows={view === "category" ? data.byCategory : data.byBrand}
              days={days}
            />
          )}
        </>
      )}
    </div>
  );
}

/**
 * Vista agrupada por categoría o marca — mismo dato que la tabla por
 * producto, solo que sumado, para decidir en qué línea de producto
 * enfocar el presupuesto de compras en vez de mirar producto por
 * producto.
 */
function GroupBreakdown({
  title,
  rows,
  days,
}: {
  title: string;
  rows: TurnoverGroupRow[];
  days: number;
}) {
  const chartData = rows.slice(0, 10);

  return (
    <>
      <Card>
        <CardHeader title={title} subtitle={`Unidades movidas en los últimos ${days} días`} />
        <div className="h-72 p-4">
          {chartData.length === 0 ? (
            <EmptyState title="Sin movimientos en este periodo" />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical" margin={{ left: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis type="number" stroke="var(--text-muted)" fontSize={12} allowDecimals={false} />
                <YAxis dataKey="name" type="category" stroke="var(--text-muted)" fontSize={11} width={140} />
                <Tooltip
                  contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--border)" }}
                />
                <Bar dataKey="unitsOut" name="Unidades" fill="var(--accent)" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Detalle" />
        {rows.length === 0 ? (
          <EmptyState title="Sin datos" />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-ink-muted">
                <th className="px-4 py-2">Nombre</th>
                <th className="px-4 py-2">Productos</th>
                <th className="px-4 py-2">Unidades movidas</th>
                <th className="px-4 py-2">Valor en inventario</th>
                <th className="px-4 py-2">Alta rotación</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((g) => (
                <tr key={g.name} className="border-b border-border last:border-0">
                  <td className="px-4 py-2 text-ink">{g.name}</td>
                  <td className="px-4 py-2 tabular text-ink-muted">{g.productCount}</td>
                  <td className="px-4 py-2 tabular text-ink">{g.unitsOut}</td>
                  <td className="px-4 py-2 tabular text-ink-muted">{formatCurrency(g.inventoryValue)}</td>
                  <td className="px-4 py-2 tabular text-success">{g.altaCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

/** Tendencia mensual de un producto — se despliega bajo su fila al hacer clic en ▸. */
function ProductTrendRow({ productId }: { productId: number }) {
  const { data, loading, error } = useFetch(
    () =>
      api.get<ProductTurnoverTrendPoint[]>(`/products/${productId}/turnover-trend`, {
        months: 6,
      }),
    [productId],
  );

  return (
    <tr className="border-b border-border bg-surface-raised/50 last:border-0">
      <td colSpan={7} className="px-4 py-3">
        {loading && (
          <div className="flex justify-center py-4">
            <Spinner />
          </div>
        )}
        {error && <ErrorBanner message={error} />}
        {data && (
          <div className="h-32">
            <p className="mb-1 text-xs uppercase tracking-wide text-ink-muted">
              Tendencia — últimos 6 meses
            </p>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ left: -20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="month" tickFormatter={formatMonthLabel} stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} width={30} allowDecimals={false} />
                <Tooltip
                  labelFormatter={(v) => formatMonthLabel(String(v))}
                  contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--border)" }}
                />
                <Line
                  type="monotone"
                  dataKey="unitsOut"
                  name="Unidades"
                  stroke="var(--accent)"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </td>
    </tr>
  );
}

/**
 * Mismo criterio visual que el Kpi del Panel (ver DashboardPage) — se
 * repite aquí en vez de exportarse desde allá porque es un detalle de
 * presentación de 15 líneas, no una pieza de dominio que convenga
 * compartir entre pantallas que no tienen otra relación entre sí.
 */
function Kpi({
  label,
  value,
  tone,
  active,
  onClick,
}: {
  label: string;
  value: string;
  tone?: "success" | "warning" | "danger";
  active?: boolean;
  onClick?: () => void;
}) {
  const toneClass =
    tone === "success"
      ? "text-success"
      : tone === "warning"
        ? "text-warning"
        : tone === "danger"
          ? "text-danger"
          : "text-ink";

  const content = (
    <Card
      className={`p-3 ${onClick ? "cursor-pointer transition-colors hover:border-accent/50" : ""} ${active ? "border-accent" : ""}`}
    >
      <p className="text-xs uppercase tracking-wide text-ink-muted">{label}</p>
      <p className={`mt-1 font-mono text-lg tabular ${toneClass}`}>{value}</p>
    </Card>
  );

  return onClick ? (
    <button type="button" className="text-left" onClick={onClick}>
      {content}
    </button>
  ) : (
    content
  );
}
