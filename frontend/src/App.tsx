import { lazy, Suspense, useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "@/lib/auth";
import { PortalAuthProvider } from "@/lib/portalAuth";
import { api } from "@/lib/api";
import { applyBusinessSettings } from "@/lib/branding";
import type { BusinessSettings } from "@/lib/types";
import { Layout } from "@/components/Layout";
import { PortalProtectedLayout } from "@/components/PortalLayout";
import { ErrorBoundary } from "@/components/ErrorBoundary";
// ChangeOwnPasswordForm se queda como import normal (no lazy): la pantalla
// de cambio de contraseña obligatorio la necesita de inmediato, antes de
// cualquier ruta — nunca detrás de una navegación que dispare su propia
// carga. Como vive en el mismo archivo que AccountPage, ese módulo ya
// queda incluido en el paquete principal de todas formas, así que
// AccountPage se importa aquí igual (lazy no ahorraría nada en ese caso).
import { AccountPage, ChangeOwnPasswordForm } from "@/pages/AccountPage";

// El resto de las páginas se cargan solo cuando se visita su ruta (antes
// todas se empaquetaban juntas en un solo archivo que el navegador tenía
// que descargar completo para poder mostrar cualquier pantalla, aunque
// fuera a abrir solo el Dashboard) — ver <Suspense> en AppRoutes.
const LoginPage = lazy(() =>
  import("@/pages/LoginPage").then((m) => ({ default: m.LoginPage })),
);
const PortalLoginPage = lazy(() =>
  import("@/pages/portal/PortalLoginPage").then((m) => ({
    default: m.PortalLoginPage,
  })),
);
const PortalOrdersPage = lazy(() =>
  import("@/pages/portal/PortalOrdersPage").then((m) => ({
    default: m.PortalOrdersPage,
  })),
);
const PortalOrderDetailPage = lazy(() =>
  import("@/pages/portal/PortalOrderDetailPage").then((m) => ({
    default: m.PortalOrderDetailPage,
  })),
);
const PortalQuotationsPage = lazy(() =>
  import("@/pages/portal/PortalQuotationsPage").then((m) => ({
    default: m.PortalQuotationsPage,
  })),
);
const PortalQuotationDetailPage = lazy(() =>
  import("@/pages/portal/PortalQuotationDetailPage").then((m) => ({
    default: m.PortalQuotationDetailPage,
  })),
);
const PortalQuotationGroupDetailPage = lazy(() =>
  import("@/pages/portal/PortalQuotationGroupDetailPage").then((m) => ({
    default: m.PortalQuotationGroupDetailPage,
  })),
);
const DashboardPage = lazy(() =>
  import("@/pages/DashboardPage").then((m) => ({ default: m.DashboardPage })),
);
const CustomersPage = lazy(() =>
  import("@/pages/CustomersPage").then((m) => ({ default: m.CustomersPage })),
);
const CustomerDetailPage = lazy(() =>
  import("@/pages/CustomerDetailPage").then((m) => ({
    default: m.CustomerDetailPage,
  })),
);
const RepairOrdersPage = lazy(() =>
  import("@/pages/RepairOrdersPage").then((m) => ({
    default: m.RepairOrdersPage,
  })),
);
const NewRepairOrderPage = lazy(() =>
  import("@/pages/NewRepairOrderPage").then((m) => ({
    default: m.NewRepairOrderPage,
  })),
);
const RepairOrderDetailPage = lazy(() =>
  import("@/pages/RepairOrderDetailPage").then((m) => ({
    default: m.RepairOrderDetailPage,
  })),
);
const ProductsPage = lazy(() =>
  import("@/pages/ProductsPage").then((m) => ({ default: m.ProductsPage })),
);
const InventoryTurnoverPage = lazy(() =>
  import("@/pages/InventoryTurnoverPage").then((m) => ({
    default: m.InventoryTurnoverPage,
  })),
);
const ProductDetailPage = lazy(() =>
  import("@/pages/ProductDetailPage").then((m) => ({
    default: m.ProductDetailPage,
  })),
);
const QuotationsPage = lazy(() =>
  import("@/pages/QuotationsPage").then((m) => ({ default: m.QuotationsPage })),
);
const NewQuotationPage = lazy(() =>
  import("@/pages/NewQuotationPage").then((m) => ({
    default: m.NewQuotationPage,
  })),
);
const QuotationDetailPage = lazy(() =>
  import("@/pages/QuotationDetailPage").then((m) => ({
    default: m.QuotationDetailPage,
  })),
);
const QuotationGroupDetailPage = lazy(() =>
  import("@/pages/QuotationGroupDetailPage").then((m) => ({
    default: m.QuotationGroupDetailPage,
  })),
);
const ServicesPage = lazy(() =>
  import("@/pages/ServicesPage").then((m) => ({ default: m.ServicesPage })),
);
const CashPage = lazy(() =>
  import("@/pages/CashPage").then((m) => ({ default: m.CashPage })),
);
const CashRegisterDetailPage = lazy(() =>
  import("@/pages/CashRegisterDetailPage").then((m) => ({
    default: m.CashRegisterDetailPage,
  })),
);
const SalesPage = lazy(() =>
  import("@/pages/SalesPage").then((m) => ({ default: m.SalesPage })),
);
const PurchasesPage = lazy(() =>
  import("@/pages/PurchasesPage").then((m) => ({ default: m.PurchasesPage })),
);
const ServiceJobsPage = lazy(() =>
  import("@/pages/ServiceJobsPage").then((m) => ({
    default: m.ServiceJobsPage,
  })),
);
const ServiceJobDetailPage = lazy(() =>
  import("@/pages/ServiceJobDetailPage").then((m) => ({
    default: m.ServiceJobDetailPage,
  })),
);
const PurchaseDetailPage = lazy(() =>
  import("@/pages/PurchaseDetailPage").then((m) => ({
    default: m.PurchaseDetailPage,
  })),
);
const SuppliersPage = lazy(() =>
  import("@/pages/SuppliersPage").then((m) => ({ default: m.SuppliersPage })),
);
const SupplierDetailPage = lazy(() =>
  import("@/pages/SupplierDetailPage").then((m) => ({
    default: m.SupplierDetailPage,
  })),
);
const WarrantiesPage = lazy(() =>
  import("@/pages/WarrantiesPage").then((m) => ({ default: m.WarrantiesPage })),
);
const WarrantyDetailPage = lazy(() =>
  import("@/pages/WarrantyDetailPage").then((m) => ({
    default: m.WarrantyDetailPage,
  })),
);
const UsersPage = lazy(() =>
  import("@/pages/UsersPage").then((m) => ({ default: m.UsersPage })),
);
const CatalogsPage = lazy(() =>
  import("@/pages/CatalogsPage").then((m) => ({ default: m.CatalogsPage })),
);
const UserDetailPage = lazy(() =>
  import("@/pages/UserDetailPage").then((m) => ({ default: m.UserDetailPage })),
);
const SettingsPage = lazy(() =>
  import("@/pages/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);
const DeviceDetailPage = lazy(() =>
  import("@/pages/DeviceDetailPage").then((m) => ({
    default: m.DeviceDetailPage,
  })),
);
const LandingPage = lazy(() =>
  import("@/pages/LandingPage").then((m) => ({ default: m.LandingPage })),
);
const CatalogPage = lazy(() =>
  import("@/pages/CatalogPage").then((m) => ({ default: m.CatalogPage })),
);
const FinancePage = lazy(() =>
  import("@/pages/FinancePage").then((m) => ({ default: m.FinancePage })),
);
const SpecialDateCampaignsPage = lazy(() =>
  import("@/pages/SpecialDateCampaignsPage").then((m) => ({
    default: m.SpecialDateCampaignsPage,
  })),
);
const ScrapBoardsPage = lazy(() =>
  import("@/pages/ScrapBoardsPage").then((m) => ({
    default: m.ScrapBoardsPage,
  })),
);
const ScrapBoardDetailPage = lazy(() =>
  import("@/pages/ScrapBoardDetailPage").then((m) => ({
    default: m.ScrapBoardDetailPage,
  })),
);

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
          <h1 className="text-xl font-semibold text-ink">
            Cambia tu contraseña
          </h1>
          <p className="text-sm text-ink-muted">
            Por seguridad, debes definir una contraseña propia antes de
            continuar.
          </p>
        </div>
        <ChangeOwnPasswordForm
          onSaved={() => updateUser({ mustChangePassword: false })}
        />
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

// Pantalla de espera mientras se descarga el código de la página pedida —
// solo se ve un instante la primera vez que se visita cada ruta (el
// navegador ya la tiene en caché después). Mismo fondo que el resto de las
// pantallas de carga de la app, para que no se note como un parpadeo raro.
function RouteFallback() {
  return <div className="flex h-screen items-center justify-center bg-bg" />;
}

function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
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
        <Route
          path="/finance"
          element={
            <ProtectedLayout>
              <FinancePage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/special-date-campaigns"
          element={
            <ProtectedLayout>
              <SpecialDateCampaignsPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/customers"
          element={
            <ProtectedLayout>
              <CustomersPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/customers/:id"
          element={
            <ProtectedLayout>
              <CustomerDetailPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/repair-orders"
          element={
            <ProtectedLayout>
              <RepairOrdersPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/repair-orders/new"
          element={
            <ProtectedLayout>
              <NewRepairOrderPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/repair-orders/:id"
          element={
            <ProtectedLayout>
              <RepairOrderDetailPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/inventory"
          element={
            <ProtectedLayout>
              <ProductsPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/inventory/turnover"
          element={
            <ProtectedLayout>
              <InventoryTurnoverPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/inventory/:id"
          element={
            <ProtectedLayout>
              <ProductDetailPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/quotations"
          element={
            <ProtectedLayout>
              <QuotationsPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/quotations/new"
          element={
            <ProtectedLayout>
              <NewQuotationPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/quotations/:id"
          element={
            <ProtectedLayout>
              <QuotationDetailPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/quotation-groups/:id"
          element={
            <ProtectedLayout>
              <QuotationGroupDetailPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/services"
          element={
            <ProtectedLayout>
              <ServicesPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/cash"
          element={
            <ProtectedLayout>
              <CashPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/cash/:id"
          element={
            <ProtectedLayout>
              <CashRegisterDetailPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/sales"
          element={
            <ProtectedLayout>
              <SalesPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/purchases"
          element={
            <ProtectedLayout>
              <PurchasesPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/service-jobs"
          element={
            <ProtectedLayout>
              <ServiceJobsPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/service-jobs/:id"
          element={
            <ProtectedLayout>
              <ServiceJobDetailPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/purchases/:id"
          element={
            <ProtectedLayout>
              <PurchaseDetailPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/suppliers"
          element={
            <ProtectedLayout>
              <SuppliersPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/suppliers/:id"
          element={
            <ProtectedLayout>
              <SupplierDetailPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/warranties"
          element={
            <ProtectedLayout>
              <WarrantiesPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/warranties/:id"
          element={
            <ProtectedLayout>
              <WarrantyDetailPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/users"
          element={
            <ProtectedLayout>
              <UsersPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/users/:id"
          element={
            <ProtectedLayout>
              <UserDetailPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/catalogs"
          element={
            <ProtectedLayout>
              <CatalogsPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/account"
          element={
            <ProtectedLayout>
              <AccountPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/settings"
          element={
            <ProtectedLayout>
              <SettingsPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/devices/:id"
          element={
            <ProtectedLayout>
              <DeviceDetailPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/scrap-boards"
          element={
            <ProtectedLayout>
              <ScrapBoardsPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/scrap-boards/:id"
          element={
            <ProtectedLayout>
              <ScrapBoardDetailPage />
            </ProtectedLayout>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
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
