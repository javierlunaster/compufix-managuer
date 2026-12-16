import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PORTAL_SESSION_EXPIRED_KEY, usePortalAuth } from "@/lib/portalAuth";
import { PortalApiError } from "@/lib/portalApi";
import { BRAND } from "@/lib/branding";
import { Button, Card, ErrorBanner, Field, Input } from "@/components/ui";

export function PortalLoginPage() {
  const { login } = usePortalAuth();
  const navigate = useNavigate();
  const [documentId, setDocumentId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem(PORTAL_SESSION_EXPIRED_KEY)) {
      sessionStorage.removeItem(PORTAL_SESSION_EXPIRED_KEY);
      setSessionExpired(true);
    }
  }, []);

  useEffect(() => {
    document.title = `Portal de clientes — ${BRAND.name}`;
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await login(documentId.trim());
      navigate("/portal/orders");
    } catch (err) {
      setError(err instanceof PortalApiError ? err.message : "No se pudo iniciar sesión");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          {/* Tarjeta blanca: el logo trae texto negro sin fondo propio,
              sobre este fondo oscuro se volvería casi invisible. */}
          <div className="mx-auto mb-3 inline-flex items-center rounded-lg bg-white px-4 py-2 shadow-sm">
            <img src={BRAND.logoUrl} alt={BRAND.name} className="h-10 w-auto" />
          </div>
          <p className="text-sm text-ink-muted">Consulta tus reparaciones</p>
        </div>

        <Card className="p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            {sessionExpired && !error && (
              <p className="rounded border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
                Tu sesión expiró — inicia sesión de nuevo.
              </p>
            )}
            {error && <ErrorBanner message={error} />}
            <Field label="Número de documento">
              <Input
                value={documentId}
                onChange={(e) => setDocumentId(e.target.value)}
                placeholder="Tu documento de identidad"
                autoFocus
                required
              />
            </Field>
            <p className="text-xs text-ink-muted">
              Ingresa con tu número de documento — es tu usuario y tu contraseña.
            </p>
            <Button type="submit" variant="primary" disabled={saving} className="w-full justify-center">
              {saving ? "Ingresando…" : "Ingresar"}
            </Button>
          </form>
        </Card>

        <p className="mt-4 text-center text-xs text-ink-muted">
          ¿No encuentras tus reparaciones? Comunícate con el taller.
        </p>
      </div>
    </div>
  );
}
