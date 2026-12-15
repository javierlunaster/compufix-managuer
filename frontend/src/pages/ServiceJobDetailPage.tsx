import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useFetch } from "@/lib/useFetch";
import type { Product, ServiceJobDetail, ServiceJobPartEntry } from "@/lib/types";
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/types";
import { Button, Card, CardHeader, EmptyState, ErrorBanner, Field, Input, Select, Spinner } from "@/components/ui";
import { CashClosedNotice } from "@/components/CashNotices";
import { DownloadPdfButton } from "@/components/DownloadPdfButton";
import { ServiceJobForm } from "@/components/ServiceJobForm";
import { ProductSearch } from "@/components/ProductSearch";
import { formatCurrency, formatDate } from "@/lib/format";

export function ServiceJobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const {
    data: job,
    loading,
    error,
    reload,
  } = useFetch(() => api.get<ServiceJobDetail>(`/service-jobs/${id}`), [id]);

  const canManageTechnicianPayment = user?.role === "Administrador" || user?.role === "Gerente";

  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <Spinner />
      </div>
    );
  }
  if (error || !job) {
    return <ErrorBanner message={error ?? "Servicio externo no encontrado"} />;
  }

  const accountNumber = String(job.accountNumber).padStart(4, "0");
  // Una vez el cliente paga, ya quedó un ingreso real en Caja ligado a
  // estos montos (ver ServiceJobsService.markClientPaid) — editar o
  // eliminar después descuadraría las cuentas, así que ambas acciones se
  // ocultan a partir de ese momento (ver update/remove en el backend).
  const canEditOrDelete = job.clientPaymentStatus === "PENDING";

  if (editing) {
    return (
      <div className="max-w-2xl space-y-4">
        <h1 className="text-xl font-semibold text-ink">
          Editar cuenta de cobro N° {accountNumber}
        </h1>
        <ServiceJobForm
          existing={job}
          onSaved={() => {
            setEditing(false);
            reload();
          }}
          onCancel={() => setEditing(false)}
        />
      </div>
    );
  }

  async function handleDelete() {
    if (
      !confirm(
        `¿Eliminar la cuenta de cobro N° ${accountNumber}? Esta acción no se puede deshacer.`,
      )
    ) {
      return;
    }
    setDeleteError(null);
    try {
      await api.delete(`/service-jobs/${id}`);
      navigate("/service-jobs");
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : "No se pudo eliminar");
    }
  }

  return (
    <div className="max-w-2xl space-y-4">
      <Link to="/service-jobs" className="text-xs text-ink-muted hover:text-accent">
        ← Volver a Servicios externos
      </Link>

      {deleteError && <ErrorBanner message={deleteError} />}

      <Card className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-ink-muted">{job.customer.fullName}</p>
            <h1 className="text-xl font-semibold text-ink">Cuenta de cobro N° {accountNumber}</h1>
            <p className="text-sm text-ink-muted">
              {formatDate(job.date)} · Técnico: {job.technician.fullName}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <DownloadPdfButton
              path={`/service-jobs/${job.id}/document`}
              filename={`cuenta-cobro-${accountNumber}.pdf`}
              label="Descargar PDF"
            />
            {canEditOrDelete && (
              <>
                <Button variant="secondary" onClick={() => setEditing(true)}>
                  Editar
                </Button>
                <Button variant="danger" onClick={handleDelete}>
                  Eliminar
                </Button>
              </>
            )}
          </div>
        </div>

        <p className="mt-3 text-sm text-ink">{job.description}</p>

        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-border pt-4 text-sm">
          <div>
            <p className="text-xs uppercase text-ink-muted">Total cobrado</p>
            <p className="tabular text-lg text-ink">{formatCurrency(job.chargedAmount)}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-ink-muted">Pago al técnico</p>
            <p
              className={`tabular text-lg ${job.technicianPaymentStatus === "PAID" ? "text-success" : "text-warning"}`}
            >
              {formatCurrency(job.amountToPayTechnician)}{" "}
              <span className="text-xs font-normal">
                ({PAYMENT_STATUS_LABELS[job.technicianPaymentStatus] ?? job.technicianPaymentStatus})
              </span>
            </p>
          </div>
        </div>
      </Card>

      <ClientPaymentCard job={job} onChanged={reload} />
      <TechnicianPaymentCard
        job={job}
        canManage={canManageTechnicianPayment}
        onChanged={reload}
      />

      <Card>
        <CardHeader title="Equipos atendidos" />
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-ink-muted">
              <th className="px-4 py-2">Marca</th>
              <th className="px-4 py-2">Código de ingreso</th>
              <th className="px-4 py-2">Observación</th>
              <th className="px-4 py-2">Valor</th>
            </tr>
          </thead>
          <tbody>
            {job.items.map((item) => (
              <tr key={item.id} className="border-b border-border last:border-0">
                <td className="px-4 py-3 text-ink">{item.brand}</td>
                <td className="px-4 py-3 text-ink-muted">{item.code ?? "—"}</td>
                <td className="px-4 py-3 text-ink">{item.observation}</td>
                <td className="px-4 py-3 tabular text-ink">{formatCurrency(item.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <ServiceJobPartsCard job={job} onChanged={reload} />

      {job.notes && (
        <Card>
          <CardHeader title="Notas" />
          <p className="p-4 text-sm text-ink">{job.notes}</p>
        </Card>
      )}
    </div>
  );
}

/**
 * Repuestos del inventario usados en este servicio externo (ver
 * ServiceJobPartsService en el backend) — mismo patrón que la pestaña
 * "Repuestos" de una orden de reparación: descuenta stock automáticamente
 * y queda listado aquí. A diferencia de esa pestaña, no afecta el total
 * cobrado (job.chargedAmount): lo que se le cobra al cliente lo siguen
 * definiendo las filas de "Equipos atendidos" de arriba.
 */
function ServiceJobPartsCard({ job, onChanged }: { job: ServiceJobDetail; onChanged: () => void }) {
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProduct) {
      setError("Busca y selecciona un producto primero");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await api.post(`/service-jobs/${job.id}/parts`, {
        productId: selectedProduct.id,
        quantity: Number(quantity),
      });
      setSelectedProduct(null);
      setQuantity("1");
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo agregar el repuesto");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Usar repuesto del inventario" subtitle="Descuenta stock automáticamente" />
        <form onSubmit={handleAdd} className="space-y-3 p-4">
          {error && <ErrorBanner message={error} />}

          {selectedProduct ? (
            <div className="flex items-center justify-between rounded border border-accent/30 bg-accent/5 px-3 py-2 text-sm">
              <div>
                <span className="font-mono text-xs text-ink-muted">{selectedProduct.sku}</span>{" "}
                <span className="text-ink">{selectedProduct.description}</span>
                <span className="ml-2 text-xs text-ink-muted">
                  (stock disponible: {selectedProduct.stock})
                </span>
              </div>
              <button
                type="button"
                className="text-xs text-ink-muted hover:text-accent"
                onClick={() => setSelectedProduct(null)}
              >
                Cambiar
              </button>
            </div>
          ) : (
            <ProductSearch onSelect={setSelectedProduct} />
          )}

          <div className="flex items-end gap-3">
            <Field label="Cantidad">
              <Input
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                required
              />
            </Field>
            <Button type="submit" variant="primary" disabled={saving || !selectedProduct}>
              {saving ? "Agregando…" : "Agregar"}
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader title="Repuestos usados" />
        {job.parts.length === 0 ? (
          <EmptyState title="Sin repuestos usados en este servicio" />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-ink-muted">
                <th className="px-4 py-2">Producto</th>
                <th className="px-4 py-2">Cant.</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {job.parts.map((p) => (
                <ServiceJobPartRow key={p.id} serviceJobId={job.id} part={p} onChanged={onChanged} />
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

function ServiceJobPartRow({
  serviceJobId,
  part,
  onChanged,
}: {
  serviceJobId: number;
  part: ServiceJobPartEntry;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRemove() {
    const confirmed = confirm(
      `¿Quitar "${part.product.description}" de este servicio? La cantidad (${part.quantity}) vuelve al inventario.`,
    );
    if (!confirmed) return;

    setBusy(true);
    setError(null);
    try {
      await api.delete(`/service-jobs/${serviceJobId}/parts/${part.id}`);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo quitar el repuesto");
    } finally {
      setBusy(false);
    }
  }

  return (
    <tr className="border-b border-border last:border-0">
      <td className="px-4 py-2 text-ink">
        {part.product.description}
        {error && <p className="text-xs text-danger">{error}</p>}
      </td>
      <td className="px-4 py-2 tabular text-ink-muted">{part.quantity}</td>
      <td className="px-4 py-2">
        <button
          onClick={handleRemove}
          disabled={busy}
          className="text-xs text-danger hover:underline disabled:opacity-50"
        >
          Quitar
        </button>
      </td>
    </tr>
  );
}

/**
 * Registrar que el cliente pagó la cuenta de cobro — se envía antes y se
 * cobra después, no es como una venta que se asume cobrada de una vez
 * (ver ServiceJobsService.markClientPaid). Abierto a cualquier personal,
 * igual que registrar un abono normal.
 */
function ClientPaymentCard({
  job,
  onChanged,
}: {
  job: ServiceJobDetail;
  onChanged: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState("CASH");

  async function handleMarkPaid() {
    if (!confirm(`¿Confirmar que ${job.customer.fullName} pagó ${formatCurrency(job.chargedAmount)}?`)) {
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await api.post(`/service-jobs/${job.id}/mark-client-paid`, { paymentMethod });
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo registrar el pago");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Pago del cliente"
        subtitle={`${formatCurrency(job.chargedAmount)} — ${PAYMENT_STATUS_LABELS[job.clientPaymentStatus] ?? job.clientPaymentStatus}`}
      />
      <div className="p-4">
        {error && (
          <div className="mb-2">
            <ErrorBanner message={error} />
          </div>
        )}
        {job.clientPaymentStatus === "PAID" ? (
          <p className="text-sm text-success">El cliente ya pagó esta cuenta de cobro.</p>
        ) : (
          <div className="space-y-3">
            <CashClosedNotice />
            <div className="flex flex-wrap items-end gap-3">
              <Field label="¿Cómo pagó?">
                <MethodSelect value={paymentMethod} onChange={setPaymentMethod} />
              </Field>
              <Button variant="primary" onClick={handleMarkPaid} disabled={saving}>
                {saving ? "Registrando…" : "Marcar como pagado por el cliente"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

/**
 * Pagarle al técnico su comisión — restringido a Administrador/Gerente
 * (dinero real saliendo de caja) y bloqueado hasta que el cliente haya
 * pagado (ver ServiceJobsService.markTechnicianPaid): no tiene sentido
 * sacar de caja un dinero que el taller todavía no ha recibido.
 */
function TechnicianPaymentCard({
  job,
  canManage,
  onChanged,
}: {
  job: ServiceJobDetail;
  canManage: boolean;
  onChanged: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState("CASH");

  async function handleMarkPaid() {
    if (
      !confirm(
        `¿Confirmar que se le pagó ${formatCurrency(job.amountToPayTechnician)} a ${job.technician.fullName}?`,
      )
    ) {
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await api.post(`/service-jobs/${job.id}/mark-technician-paid`, { paymentMethod });
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo registrar el pago");
    } finally {
      setSaving(false);
    }
  }

  if (job.technicianPaymentStatus === "PAID") {
    return (
      <Card>
        <CardHeader title="Pago al técnico" />
        <p className="p-4 text-sm text-success">
          Ya se le pagó a {job.technician.fullName} su comisión de{" "}
          {formatCurrency(job.amountToPayTechnician)}.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader
        title="Pago al técnico"
        subtitle={`${formatCurrency(job.amountToPayTechnician)} para ${job.technician.fullName}`}
      />
      <div className="p-4">
        {error && (
          <div className="mb-2">
            <ErrorBanner message={error} />
          </div>
        )}
        {job.clientPaymentStatus !== "PAID" ? (
          <p className="text-sm text-ink-muted">
            El cliente todavía no ha pagado esta cuenta de cobro — regístralo primero para poder
            pagarle al técnico.
          </p>
        ) : canManage ? (
          <div className="flex flex-wrap items-end gap-3">
            <Field label="¿Cómo se le pagó?">
              <MethodSelect value={paymentMethod} onChange={setPaymentMethod} />
            </Field>
            <Button variant="primary" onClick={handleMarkPaid} disabled={saving}>
              {saving ? "Registrando…" : "Marcar como pagado al técnico"}
            </Button>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">
            Falta pagarle al técnico su parte — solo un Administrador o Gerente puede
            registrarlo.
          </p>
        )}
      </div>
    </Card>
  );
}

/** Método de pago: solo el efectivo cuenta en el arqueo del cajón. */
function MethodSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      {Object.entries(PAYMENT_METHOD_LABELS).map(([method, label]) => (
        <option key={method} value={method}>
          {label}
        </option>
      ))}
    </Select>
  );
}
