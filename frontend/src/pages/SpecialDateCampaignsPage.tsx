import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useFetch } from "@/lib/useFetch";
import type { SpecialDateCampaignList, SpecialDateCampaignSummary } from "@/lib/types";
import { Button, Card, CardHeader, ErrorBanner, Spinner } from "@/components/ui";
import { formatDate, formatDateTime } from "@/lib/format";

export function SpecialDateCampaignsPage() {
  const { data, loading, error, reload } = useFetch(
    () => api.get<SpecialDateCampaignList>("/special-date-campaigns"),
    [],
  );

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink">Mensajes por fecha especial</h1>
        <p className="text-sm text-ink-muted">
          Saludos prefabricados para fechas importantes en Colombia — se envían por correo a
          todos los clientes activos con correo registrado.
          {data && (
            <>
              {" "}
              Clientes que recibirían el correo hoy: <strong>{data.customersWithEmail}</strong>.
            </>
          )}
        </p>
      </div>

      {loading && (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      )}
      {error && <ErrorBanner message={error} />}

      {data && (
        <div className="space-y-4">
          {data.campaigns.map((c) => (
            <CampaignCard key={c.key} campaign={c} onSent={reload} />
          ))}
        </div>
      )}
    </div>
  );
}

function CampaignCard({
  campaign,
  onSent,
}: {
  campaign: SpecialDateCampaignSummary;
  onSent: () => void;
}) {
  const [previewSubject, setPreviewSubject] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ sent: number; failed: number; total: number } | null>(
    null,
  );

  async function togglePreview() {
    if (previewHtml) {
      setPreviewHtml(null);
      return;
    }
    setError(null);
    setLoadingPreview(true);
    try {
      const res = await api.get<{ subject: string; html: string }>(
        `/special-date-campaigns/${campaign.key}/preview`,
      );
      setPreviewSubject(res.subject);
      setPreviewHtml(res.html);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cargar la vista previa");
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleSend() {
    const confirmed = confirm(
      campaign.sentThisYear
        ? `"${campaign.label}" ya se envió este año (${campaign.sentCount} correos). ¿Reenviarla de todas formas a todos los clientes con correo registrado?`
        : `¿Enviar el saludo de "${campaign.label}" a todos los clientes activos con correo registrado? Esta acción no se puede deshacer.`,
    );
    if (!confirmed) return;

    setSending(true);
    setError(null);
    setResult(null);
    try {
      const res = await api.post<{ sent: number; failed: number; total: number }>(
        `/special-date-campaigns/${campaign.key}/send`,
        { force: campaign.sentThisYear },
      );
      setResult(res);
      onSent();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo enviar la campaña");
    } finally {
      setSending(false);
    }
  }

  return (
    <Card>
      <CardHeader title={campaign.label} subtitle={formatDate(campaign.date)} />
      <div className="space-y-3 p-4">
        {error && <ErrorBanner message={error} />}

        {campaign.sentThisYear && (
          <p className="text-xs text-warning">
            Ya se envió este año el {formatDateTime(campaign.sentAt!)} — {campaign.sentCount}{" "}
            correos enviados
            {campaign.failedCount ? `, ${campaign.failedCount} fallaron` : ""}.
          </p>
        )}

        {result && (
          <p className="text-xs text-success">
            Enviado: {result.sent} de {result.total} correos
            {result.failed ? ` (${result.failed} fallaron)` : ""}.
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="secondary" onClick={togglePreview} disabled={loadingPreview}>
            {loadingPreview ? "Cargando…" : previewHtml ? "Ocultar vista previa" : "Vista previa"}
          </Button>
          <Button type="button" variant="primary" onClick={handleSend} disabled={sending}>
            {sending ? "Enviando…" : campaign.sentThisYear ? "Reenviar a todos" : "Enviar a todos"}
          </Button>
        </div>

        {previewHtml && (
          <div className="space-y-1">
            <p className="text-xs text-ink-muted">Asunto: {previewSubject}</p>
            <iframe
              title={`Vista previa — ${campaign.label}`}
              srcDoc={previewHtml}
              className="h-96 w-full rounded border border-border bg-white"
            />
          </div>
        )}
      </div>
    </Card>
  );
}
