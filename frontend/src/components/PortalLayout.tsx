import { useEffect, type ReactNode } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { usePortalAuth } from "@/lib/portalAuth";
import { BRAND, WHATSAPP_URL } from "@/lib/branding";

export function PortalProtectedLayout({ children }: { children: ReactNode }) {
  const { customer, loading, logout } = usePortalAuth();
  const navigate = useNavigate();

  // Antes la pestaña decía "Panel de gestión" (el título genérico de
  // index.html, pensado para el panel del personal) también aquí en el
  // portal del cliente — confuso para quien no trabaja en el taller.
  useEffect(() => {
    document.title = `Portal de clientes — ${BRAND.name}`;
  }, []);

  if (loading) {
    return <div className="flex h-screen items-center justify-center bg-bg" />;
  }
  if (!customer) {
    return <Navigate to="/portal/login" replace />;
  }

  function handleLogout() {
    logout();
    navigate("/portal/login");
  }

  return (
    <div className="min-h-screen bg-bg">
      <header className="flex items-center justify-between border-b border-border px-6 py-4">
        <div className="flex items-center gap-6">
          {/* Tarjeta blanca: el logo trae texto negro sin fondo propio, y
              este encabezado (como el resto del portal) es oscuro. */}
          <div className="flex items-center rounded bg-white px-2 py-1 shadow-sm">
            <img src={BRAND.logoUrl} alt={BRAND.shortName} className="h-7 w-auto" />
          </div>
          <nav className="flex gap-4 text-sm text-ink-muted">
            <Link to="/portal/orders" className="hover:text-accent">
              Mis reparaciones
            </Link>
            <Link to="/portal/quotations" className="hover:text-accent">
              Mis cotizaciones
            </Link>
          </nav>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <a
            href={WHATSAPP_URL}
            target="_blank"
            rel="noreferrer"
            className="rounded border border-border px-3 py-1.5 text-success hover:bg-surface-raised"
          >
            Escribir al taller
          </a>
          <span className="text-ink-muted">{customer.fullName}</span>
          <button onClick={handleLogout} className="text-ink-muted underline decoration-dotted hover:text-accent">
            Salir
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-2xl p-6">{children}</main>
    </div>
  );
}
