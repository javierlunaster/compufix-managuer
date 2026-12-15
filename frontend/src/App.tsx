import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "@/lib/auth";
import { PortalAuthProvider } from "@/lib/portalAuth";
import { api } from "@/lib/api";
import { applyBusinessSettings } from "@/lib/branding";
import type { BusinessSettings } from "@/lib/types";
import { Layout } from "@/components/Layout";
import { PortalProtectedLayout } from "@/components/PortalLayout";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LoginPage } from "@/pages/LoginPage";
import { PortalLoginPage } from "@/pages/portal/PortalLoginPage";
import { PortalOrdersPage } from "@/pages/portal/PortalOrdersPage";
import { PortalOrderDetailPage } from "@/pages/portal/PortalOrderDetailPage";
import { PortalQuotationsPage } from "@/pages/portal/PortalQuotationsPage";
import { PortalQuotationDetailPage } from "@/pages/portal/PortalQuotationDetailPage";
import { PortalQuotationGroupDetailPage } from "@/pages/portal/PortalQuotationGroupDetailPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { CustomersPage } from "@/pages/CustomersPage";
import { CustomerDetailPage } from "@/pages/CustomerDetailPage";
import { RepairOrdersPage } from "@/pages/RepairOrdersPage";
import { NewRepairOrderPage } from "@/pages/NewRepairOrderPage";
import { RepairOrderDetailPage } from "@/pages/RepairOrderDetailPage";
import { ProductsPage } from "@/pages/ProductsPage";
import { InventoryTurnoverPage } from "@/pages/InventoryTurnoverPage";
import { ProductDetailPage } from "@/pages/ProductDetailPage";
import { QuotationsPage } from "@/pages/QuotationsPage";
import { NewQuotationPage } from "@/pages/NewQuotationPage";
import { QuotationDetailPage } from "@/pages/QuotationDetailPage";
import { QuotationGroupDetailPage } from "@/pages/QuotationGroupDetailPage";
import { ServicesPage } from "@/pages/ServicesPage";
import { CashPage } from "@/pages/CashPage";
import { CashRegisterDetailPage } from "@/pages/CashRegisterDetailPage";
import { SalesPage } from "@/pages/SalesPage";
import { PurchasesPage } from "@/pages/PurchasesPage";
import { ServiceJobsPage } from "@/pages/ServiceJobsPage";
import { ServiceJobDetailPage } from "@/pages/ServiceJobDetailPage";
import { PurchaseDetailPage } from "@/pages/PurchaseDetailPage";
import { SuppliersPage } from "@/pages/SuppliersPage";
import { SupplierDetailPage } from "@/pages/SupplierDetailPage";
import { WarrantiesPage } from "@/pages/WarrantiesPage";
import { WarrantyDetailPage } from "@/pages/WarrantyDetailPage";
import { UsersPage } from "@/pages/UsersPage";
import { CatalogsPage } from "@/pages/CatalogsPage";
import { UserDetailPage } from "@/pages/UserDetailPage";
import { AccountPage, ChangeOwnPasswordForm } from "@/pages/AccountPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { DeviceDetailPage } from "@/pages/DeviceDetailPage";
import { LandingPage } from "@/pages/LandingPage";
import { CatalogPage } from "@/pages/CatalogPage";
import { FinancePage } from "@/pages/FinancePage";
import { ScrapBoardsPage } from "@/pages/ScrapBoardsPage";
import { ScrapBoardDetailPage } from "@/pages/ScrapBoardDetailPage";

// Pantalla completa que bloquea el resto de la app hasta que la persona
// cambie la contraseña que le asignaron (la de ejemplo del seed, o una
// que le dio un administrador) — se muestra en vez de Layout/children,
// no encima, para que no haya forma de esquivarla navegando a otra ruta.
function ForcedPasswordChangeScreen() {
  const { updateUser } = useAuth();

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4">
      <div className="w-full max-w-md space-y-4">
        <div>
          <h1 className="text-xl font-semibold text-ink">Cambia tu contraseña</h1>
          <p className="text-sm text-ink-muted">
            Por seguridad, debes definir una contraseña propia antes de continuar.
          </p>
        </div>
        <ChangeOwnPasswordForm onSaved={() => updateUser({ mustChangePassword: false })} />
      </div>
    </div>
  );
}

function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="flex h-screen items-center justify-center bg-bg" />;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (user.mustChangePassword) {
    return <ForcedPasswordChangeScreen />;
  }
  return (
    <Layout>
      {/* La key por ruta hace que el ErrorBoundary se reinicie al navegar
          a otra pantalla — si una página tuvo un error, no queda "atascada"
          mostrando el mensaje de error al volver a intentar desde el menú. */}
      <ErrorBoundary key={location.pathname}>{children}</ErrorBoundary>
    </Layout>
  );
}

// "/" hace doble función: sin sesión, es la página pública de presentación
// del negocio (LandingPage); con sesión activa, sigue siendo el Dashboard
// de siempre. Así un visitante nuevo entiende qué hace el taller antes de
// pedirle que inicie sesión, sin tocar el comportamiento para el personal.
function HomeGate() {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="flex h-screen items-center justify-center bg-bg" />;
  }
  if (!user) {
    return <LandingPage />;
  }
  return (
    <ProtectedLayout>
      <DashboardPage />
    </ProtectedLayout>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      {/* Vitrina pública de productos — sin login, sin Layout, pensada
          para compartir el link directo con un cliente. */}
      <Route path="/catalogo" element={<CatalogPage />} />

      {/* Portal de clientes: rutas completamente separadas del personal —
          ni comparten Layout, ni ProtectedLayout, ni sesión. */}
      <Route path="/portal/login" element={<PortalLoginPage />} />
      <Route
        path="/portal/orders"
        element={
          <PortalProtectedLayout>
            <PortalOrdersPage />
          </PortalProtectedLayout>
        }
      />
      <Route
        path="/portal/orders/:id"
        element={
          <PortalProtectedLayout>
            <PortalOrderDetailPage />
          </PortalProtectedLayout>
        }
      />
      <Route
        path="/portal/quotations"
        element={
          <PortalProtectedLayout>
            <PortalQuotationsPage />
          </PortalProtectedLayout>
        }
      />
      <Route
        path="/portal/quotations/:id"
        element={
          <PortalProtectedLayout>
            <PortalQuotationDetailPage />
          </PortalProtectedLayout>
        }
      />
      <Route
        path="/portal/quotation-groups/:id"
        element={
          <PortalProtectedLayout>
            <PortalQuotationGroupDetailPage />
          </PortalProtectedLayout>
        }
      />

      <Route path="/" element={<HomeGate />} />
      <Route path="/finance" element={<ProtectedLayout><FinancePage /></ProtectedLayout>} />
      <Route path="/customers" element={<ProtectedLayout><CustomersPage /></ProtectedLayout>} />
      <Route path="/customers/:id" element={<ProtectedLayout><CustomerDetailPage /></ProtectedLayout>} />
      <Route path="/repair-orders" element={<ProtectedLayout><RepairOrdersPage /></ProtectedLayout>} />
      <Route path="/repair-orders/new" element={<ProtectedLayout><NewRepairOrderPage /></ProtectedLayout>} />
      <Route path="/repair-orders/:id" element={<ProtectedLayout><RepairOrderDetailPage /></ProtectedLayout>} />
      <Route path="/inventory" element={<ProtectedLayout><ProductsPage /></ProtectedLayout>} />
      <Route path="/inventory/turnover" element={<ProtectedLayout><InventoryTurnoverPage /></ProtectedLayout>} />
      <Route path="/inventory/:id" element={<ProtectedLayout><ProductDetailPage /></ProtectedLayout>} />
      <Route path="/quotations" element={<ProtectedLayout><QuotationsPage /></ProtectedLayout>} />
      <Route path="/quotations/new" element={<ProtectedLayout><NewQuotationPage /></ProtectedLayout>} />
      <Route path="/quotations/:id" element={<ProtectedLayout><QuotationDetailPage /></ProtectedLayout>} />
      <Route path="/quotation-groups/:id" element={<ProtectedLayout><QuotationGroupDetailPage /></ProtectedLayout>} />
      <Route path="/services" element={<ProtectedLayout><ServicesPage /></ProtectedLayout>} />
      <Route path="/cash" element={<ProtectedLayout><CashPage /></ProtectedLayout>} />
      <Route path="/cash/:id" element={<ProtectedLayout><CashRegisterDetailPage /></ProtectedLayout>} />
      <Route path="/sales" element={<ProtectedLayout><SalesPage /></ProtectedLayout>} />
      <Route path="/purchases" element={<ProtectedLayout><PurchasesPage /></ProtectedLayout>} />
      <Route path="/service-jobs" element={<ProtectedLayout><ServiceJobsPage /></ProtectedLayout>} />
      <Route path="/service-jobs/:id" element={<ProtectedLayout><ServiceJobDetailPage /></ProtectedLayout>} />
      <Route path="/purchases/:id" element={<ProtectedLayout><PurchaseDetailPage /></ProtectedLayout>} />
      <Route path="/suppliers" element={<ProtectedLayout><SuppliersPage /></ProtectedLayout>} />
      <Route path="/suppliers/:id" element={<ProtectedLayout><SupplierDetailPage /></ProtectedLayout>} />
      <Route path="/warranties" element={<ProtectedLayout><WarrantiesPage /></ProtectedLayout>} />
      <Route path="/warranties/:id" element={<ProtectedLayout><WarrantyDetailPage /></ProtectedLayout>} />
      <Route path="/users" element={<ProtectedLayout><UsersPage /></ProtectedLayout>} />
      <Route path="/users/:id" element={<ProtectedLayout><UserDetailPage /></ProtectedLayout>} />
      <Route path="/catalogs" element={<ProtectedLayout><CatalogsPage /></ProtectedLayout>} />
      <Route path="/account" element={<ProtectedLayout><AccountPage /></ProtectedLayout>} />
      <Route path="/settings" element={<ProtectedLayout><SettingsPage /></ProtectedLayout>} />
      <Route path="/devices/:id" element={<ProtectedLayout><DeviceDetailPage /></ProtectedLayout>} />
      <Route path="/scrap-boards" element={<ProtectedLayout><ScrapBoardsPage /></ProtectedLayout>} />
      <Route path="/scrap-boards/:id" element={<ProtectedLayout><ScrapBoardDetailPage /></ProtectedLayout>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

// La marca (nombre, logo, colores) vive en `BRAND` (lib/branding.ts), un
// objeto mutable leído por 6+ pantallas distintas. Este efecto corre una
// sola vez al arrancar la app, trae lo guardado en Configuración (endpoint
// público, no requiere sesión) y lo aplica con `applyBusinessSettings()`
// — el `setReady` fuerza un único re-render de todo el árbol para que esas
// pantallas, que ya se habían montado con los valores de respaldo, vuelvan
// a leer `BRAND` con los valores reales sin que cada una tenga que hacer
// su propio fetch.
function useBusinessBranding() {
  const [, setReady] = useState(0);

  useEffect(() => {
    api
      .get<BusinessSettings>("/business-settings")
      .then((settings) => {
        applyBusinessSettings(settings);
        setReady((n) => n + 1);
      })
      .catch(() => {
        // Sin conexión o backend caído al momento de cargar: se sigue con
        // los valores de respaldo (VITE_*) — nunca bloquea la app.
      });
  }, []);
}

export function App() {
  useBusinessBranding();

  return (
    <AuthProvider>
      <PortalAuthProvider>
        <AppRoutes />
      </PortalAuthProvider>
    </AuthProvider>
  );
}
