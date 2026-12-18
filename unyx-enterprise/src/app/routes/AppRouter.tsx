import { lazy, Suspense } from "react"
import type { ReactNode } from "react"
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom"
import { isRecoveryPending, RESET_PASSWORD_PATH } from "@/features/auth/passwordRecovery"
import { ResetPasswordPage } from "@/features/auth/ResetPasswordPage"

import { AppLayout } from "@/app/layout/AppLayout"
import { useAuth } from "@/app/providers/auth-context"
import { ErrorBoundary } from "@/components/shared/ErrorBoundary"
import { StateBlock } from "@/components/shared/StateBlock"
import { LegalAcceptanceGate } from "@/features/legal/LegalAcceptanceGate"
import { hasAcceptedCurrentLegal } from "@/features/legal/legalVersion"
import { hasStaffDevice } from "@/features/staff/staffAccess"
import { canAccessUser, type PermissionKey } from "@/lib/permissions"

const AccessChoicePage = lazy(() =>
  import("@/features/auth/AccessChoicePage").then((m) => ({ default: m.AccessChoicePage }))
)
const AcademyPage = lazy(() =>
  import("@/features/academy/AcademyPage").then((m) => ({ default: m.AcademyPage }))
)
const AiPage = lazy(() =>
  import("@/features/ai/AiPage").then((m) => ({ default: m.AiPage }))
)
const AlertsPage = lazy(() =>
  import("@/features/alerts/AlertsPage").then((m) => ({ default: m.AlertsPage }))
)
const AllocationPage = lazy(() =>
  import("@/features/allocation/AllocationPage").then((m) => ({ default: m.AllocationPage }))
)
const AuditPage = lazy(() =>
  import("@/features/audit/AuditPage").then((m) => ({ default: m.AuditPage }))
)
const FinancePage = lazy(() =>
  import("@/features/finance/FinancePage").then((m) => ({ default: m.FinancePage }))
)
const StockPage = lazy(() =>
  import("@/features/stock/StockPage").then((m) => ({ default: m.StockPage }))
)
const SuppliersPage = lazy(() =>
  import("@/features/purchases/SuppliersPage").then((m) => ({ default: m.SuppliersPage }))
)
const SupplierDetailPage = lazy(() =>
  import("@/features/purchases/SupplierDetailPage").then((m) => ({ default: m.SupplierDetailPage }))
)
const PurchasesPage = lazy(() =>
  import("@/features/purchases/PurchasesPage").then((m) => ({ default: m.PurchasesPage }))
)
const CommercialPage = lazy(() =>
  import("@/features/commercial/CommercialPage").then((m) => ({ default: m.CommercialPage }))
)
const ProfilePage = lazy(() =>
  import("@/features/profile/ProfilePage").then((m) => ({ default: m.ProfilePage }))
)
const BillingPage = lazy(() =>
  import("@/features/billing/BillingPage").then((m) => ({ default: m.BillingPage }))
)
const PlatformAdminPage = lazy(() =>
  import("@/features/platform/PlatformAdminPage").then((m) => ({ default: m.PlatformAdminPage }))
)
const BranchesPage = lazy(() =>
  import("@/features/branches/BranchesPage").then((m) => ({ default: m.BranchesPage }))
)
const TablesPage = lazy(() => import("@/features/restaurant/TablesPage").then((m) => ({ default: m.TablesPage })))
const KitchenPage = lazy(() => import("@/features/restaurant/KitchenPage").then((m) => ({ default: m.KitchenPage })))
const RecipesPage = lazy(() => import("@/features/recipes/RecipesPage").then((m) => ({ default: m.RecipesPage })))
const ImoPage = lazy(() => import("@/features/imo/ImoPage").then((m) => ({ default: m.ImoPage })))
const ChecklistsPage = lazy(() =>
  import("@/features/checklists/ChecklistsPage").then((m) => ({ default: m.ChecklistsPage }))
)
const CommsPage = lazy(() =>
  import("@/features/comms/CommsPage").then((m) => ({ default: m.CommsPage }))
)
const CustomersPage = lazy(() =>
  import("@/features/customers/CustomersPage").then((m) => ({ default: m.CustomersPage }))
)
const HomePage = lazy(() =>
  import("@/features/home/HomePage").then((m) => ({ default: m.HomePage }))
)
const DashboardPage = lazy(() =>
  import("@/features/dashboard/DashboardPage").then((m) => ({ default: m.DashboardPage }))
)
const DeliveriesPage = lazy(() =>
  import("@/features/deliveries/DeliveriesPage").then((m) => ({ default: m.DeliveriesPage }))
)
const EmployeesPage = lazy(() =>
  import("@/features/employees/EmployeesPage").then((m) => ({ default: m.EmployeesPage }))
)
const FiscalDocumentsPage = lazy(() =>
  import("@/features/pos/FiscalDocumentsPage").then((m) => ({ default: m.FiscalDocumentsPage }))
)
const GamePage = lazy(() =>
  import("@/features/game/GamePage").then((m) => ({ default: m.GamePage }))
)
const LoginPage = lazy(() =>
  import("@/features/auth/LoginPage").then((m) => ({ default: m.LoginPage }))
)
const OperationalFormsPage = lazy(() =>
  import("@/features/frontstore/OperationalFormsPage").then((m) => ({ default: m.OperationalFormsPage }))
)
const OperationalNotesPage = lazy(() =>
  import("@/features/frontstore/OperationalNotesPage").then((m) => ({ default: m.OperationalNotesPage }))
)
const PosCashPage = lazy(() =>
  import("@/features/pos/PosCashPage").then((m) => ({ default: m.PosCashPage }))
)
const PosProductsPage = lazy(() =>
  import("@/features/pos/PosProductsPage").then((m) => ({ default: m.PosProductsPage }))
)
const CustomerOrdersPage = lazy(() =>
  import("@/features/pos/CustomerOrdersPage").then((m) => ({ default: m.CustomerOrdersPage }))
)
const CashierDiscountPage = lazy(() =>
  import("@/features/pos/CashierDiscountPage").then((m) => ({ default: m.CashierDiscountPage }))
)
const CoinExchangePage = lazy(() =>
  import("@/features/pos/CoinExchangePage").then((m) => ({ default: m.CoinExchangePage }))
)
const PosterEditorPage = lazy(() =>
  import("@/features/pos/PosterEditorPage").then((m) => ({ default: m.PosterEditorPage }))
)
const PosSalesPage = lazy(() =>
  import("@/features/pos/PosSalesPage").then((m) => ({ default: m.PosSalesPage }))
)
const PosSellPage = lazy(() =>
  import("@/features/pos/PosSellPage").then((m) => ({ default: m.PosSellPage }))
)
const ReportsPage = lazy(() =>
  import("@/features/reports/ReportsPage").then((m) => ({ default: m.ReportsPage }))
)
const SchedulesPage = lazy(() =>
  import("@/features/schedules/SchedulesPage").then((m) => ({ default: m.SchedulesPage }))
)
const SettingsPage = lazy(() =>
  import("@/features/settings/SettingsPage").then((m) => ({ default: m.SettingsPage }))
)
const StaffPage = lazy(() =>
  import("@/features/staff/StaffPage").then((m) => ({ default: m.StaffPage }))
)
const PublicMenuPage = lazy(() =>
  import("@/features/restaurant/PublicMenuPage").then((m) => ({ default: m.PublicMenuPage }))
)
const LandingPage = lazy(() => import("@/features/site/LandingPage").then((m) => ({ default: m.LandingPage })))
const TermsPage = lazy(() =>
  import("@/features/legal/TermsPage").then((m) => ({ default: m.TermsPage }))
)
const PrivacyPage = lazy(() =>
  import("@/features/legal/PrivacyPage").then((m) => ({ default: m.PrivacyPage }))
)
const UsersPage = lazy(() =>
  import("@/features/users/UsersPage").then((m) => ({ default: m.UsersPage }))
)

function ProtectedRoute() {
  const { loading, session } = useAuth()

  if (loading) {
    return (
      <main className="min-h-screen bg-[color:var(--bg-app)] p-6">
        <StateBlock type="loading" title="Iniciando plataforma" />
      </main>
    )
  }

  if (!session) return <Navigate to="/login" replace />

  if (!hasAcceptedCurrentLegal(session.user)) return <LegalAcceptanceGate />

  return <Outlet />
}

function RequirePermission({ perm }: { perm: PermissionKey }) {
  const { profile } = useAuth()
  if (!profile || !canAccessUser(profile, perm)) {
    return <Navigate to="/app" replace />
  }
  return <Outlet />
}

/** Quem chegou pelo link de recuperação vai para a tela de nova senha antes de qualquer outra. */
function RecoveryRedirect() {
  const { pathname } = useLocation()
  if (isRecoveryPending() && pathname !== RESET_PASSWORD_PATH) return <Navigate to={RESET_PASSWORD_PATH} replace />
  return null
}

/**
 * "/" é a apresentação da plataforma. Quem já está logado vai direto para o app, e o
 * computador que já recebeu um fiscal (entrada pelo código da loja) continua abrindo no login.
 */
function HomeRoute() {
  const { loading, session } = useAuth()
  if (loading) return <main className="min-h-screen bg-[#0b1020]" />
  if (session) return <Navigate to="/app" replace />
  if (hasStaffDevice()) return <Navigate to="/login" replace />
  return <LandingPage />
}

function RouteFallback() {
  return (
    <main className="min-h-screen bg-[color:var(--bg-app)] p-6">
      <StateBlock type="loading" title="Carregando modulo" />
    </main>
  )
}

function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>
}

export function AppRouter() {
  const basename =
    import.meta.env.BASE_URL === "/"
      ? undefined
      : import.meta.env.BASE_URL.replace(/\/$/, "")

  return (
    <BrowserRouter basename={basename}>
      <RouteErrorBoundary>
      <Suspense fallback={<RouteFallback />}>
        <RecoveryRedirect />
        <Routes>
          <Route path={RESET_PASSWORD_PATH} element={<ResetPasswordPage />} />
          <Route path="/" element={<HomeRoute />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/site" element={<LandingPage />} />
          <Route path="/termos" element={<TermsPage />} />
          <Route path="/privacidade" element={<PrivacyPage />} />
          <Route path="/cardapio/:orgId" element={<PublicMenuPage />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/access" element={<AccessChoicePage />} />
            <Route path="/app" element={<AppLayout />}>
              <Route index element={<HomePage />} />
              <Route element={<RequirePermission perm="dashboard" />}>
                <Route path="dashboard" element={<DashboardPage />} />
              </Route>

            <Route element={<RequirePermission perm="operations" />}>
              <Route path="allocation" element={<AllocationPage />} />
              <Route path="operations" element={<Navigate to="/app/allocation" replace />} />
              <Route path="break-room" element={<Navigate to="/app/allocation" replace />} />
            </Route>
            <Route element={<RequirePermission perm="alerts" />}>
              <Route path="alerts" element={<AlertsPage />} />
            </Route>
            <Route element={<RequirePermission perm="schedules" />}>
              <Route path="schedules" element={<SchedulesPage />} />
            </Route>
            <Route element={<RequirePermission perm="checklists" />}>
              <Route path="checklists" element={<ChecklistsPage />} />
            </Route>
            <Route element={<RequirePermission perm="front_notes" />}>
              <Route path="notes" element={<OperationalNotesPage />} />
            </Route>
            <Route element={<RequirePermission perm="front_forms" />}>
              <Route path="forms" element={<OperationalFormsPage />} />
            </Route>

            <Route element={<RequirePermission perm="branches" />}>
              <Route path="branches" element={<BranchesPage />} />
            </Route>
            <Route element={<RequirePermission perm="employees" />}>
              <Route path="employees" element={<EmployeesPage />} />
            </Route>
            <Route element={<RequirePermission perm="customers" />}>
              <Route path="customers" element={<CustomersPage />} />
            </Route>
            <Route element={<RequirePermission perm="users" />}>
              <Route path="users" element={<UsersPage />} />
              <Route path="staff" element={<StaffPage />} />
            </Route>
            <Route element={<RequirePermission perm="settings" />}>
              <Route path="settings" element={<SettingsPage />} />
            </Route>

            <Route element={<RequirePermission perm="pos_sell" />}>
              <Route path="pos/sell" element={<PosSellPage />} />
              <Route path="pos/delivery" element={<PosSellPage initialWorkspace="delivery" />} />
            </Route>
            <Route element={<RequirePermission perm="pos_tables" />}>
              <Route path="pos/tables" element={<TablesPage />} />
            </Route>
            <Route element={<RequirePermission perm="pos_cash" />}>
              <Route path="pos/cash" element={<PosCashPage />} />
            </Route>
            <Route element={<RequirePermission perm="pos_products" />}>
              <Route path="pos/products" element={<PosProductsPage />} />
            </Route>
            <Route element={<RequirePermission perm="pos_cash" />}>
              <Route path="pos/discounts" element={<CashierDiscountPage />} />
              <Route path="pos/coins" element={<CoinExchangePage />} />
              <Route path="pos/orders" element={<CustomerOrdersPage />} />
            </Route>
            <Route element={<RequirePermission perm="pos_posters" />}>
              <Route path="pos/posters" element={<PosterEditorPage />} />
            </Route>
            <Route element={<RequirePermission perm="pos_sales" />}>
              <Route path="pos/sales" element={<PosSalesPage />} />
            </Route>
            <Route element={<RequirePermission perm="production_orders" />}>
              <Route path="pos/production" element={<PosSellPage initialWorkspace="production" />} />
              <Route path="pos/kitchen" element={<KitchenPage />} />
            </Route>
            <Route element={<RequirePermission perm="fiscal_documents" />}>
              <Route path="pos/fiscal" element={<FiscalDocumentsPage />} />
            </Route>
            <Route element={<RequirePermission perm="deliveries" />}>
              <Route path="deliveries" element={<DeliveriesPage />} />
            </Route>

            <Route element={<RequirePermission perm="pos_sales" />}>
              <Route path="finance" element={<FinancePage />} />
              <Route path="commercial" element={<CommercialPage />} />
            </Route>
            <Route element={<RequirePermission perm="pos_products" />}>
              <Route path="stock" element={<StockPage />} />
              <Route path="recipes" element={<RecipesPage />} />
              <Route path="purchases" element={<PurchasesPage />} />
              <Route path="suppliers" element={<SuppliersPage />} />
              <Route path="suppliers/:id" element={<SupplierDetailPage />} />
            </Route>

            <Route element={<RequirePermission perm="reports" />}>
              <Route path="reports" element={<ReportsPage />} />
            </Route>
            <Route element={<RequirePermission perm="imo" />}>
              <Route path="imo" element={<ImoPage />} />
              <Route path="imo/:tab" element={<ImoPage />} />
              <Route path="imo/:tab/:id" element={<ImoPage />} />
            </Route>
            <Route element={<RequirePermission perm="audit" />}>
              <Route path="audit" element={<AuditPage />} />
            </Route>

            <Route element={<RequirePermission perm="comms" />}>
              <Route path="comms" element={<CommsPage />} />
            </Route>
            <Route element={<RequirePermission perm="game" />}>
              <Route path="game" element={<GamePage />} />
            </Route>
            <Route element={<RequirePermission perm="academy" />}>
              <Route path="academy" element={<AcademyPage />} />
            </Route>
            <Route element={<RequirePermission perm="ai" />}>
              <Route path="ai" element={<AiPage />} />
            </Route>

            {/* As proprias telas checam o acesso (dono/admin e equipe Ostrian). */}
            <Route path="profile" element={<ProfilePage />} />
            <Route path="billing" element={<BillingPage />} />
            <Route path="platform" element={<PlatformAdminPage />} />
            <Route path="platform/:tab" element={<PlatformAdminPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
      </RouteErrorBoundary>
    </BrowserRouter>
  )
}
