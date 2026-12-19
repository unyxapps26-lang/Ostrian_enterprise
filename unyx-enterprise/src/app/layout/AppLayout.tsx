import { useEffect, useState, type CSSProperties } from "react"

import {
  Building2,
  FlaskConical,
  ShieldCheck,
  ChevronDown,
  LogOut,
  Menu,
  Moon,
  Palette,
  Search,
  ShoppingCart,
  Star,
  Sun,
  X,
  Lock,
} from "lucide-react"
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom"
import { useAppStore } from "@/store/useAppStore"

import { useAuth } from "@/app/providers/auth-context"
import { useTheme } from "@/app/providers/theme-context"
import { AppearanceDialog } from "@/app/layout/AppearanceDialog"
import { BranchSelector } from "@/components/shared/BranchSelector"
import { StateBlock } from "@/components/shared/StateBlock"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { isNavItemVisible, navGroups, navItemDescription, roleLabel } from "@/app/layout/navConfig"
import { CommandPalette, type PaletteItem } from "@/app/layout/CommandPalette"
import { useNavFavorites } from "@/app/layout/navFavorites"
import { readRecentModules, recordRecentModule } from "@/features/home/recentModules"
import { OnboardingPage } from "@/features/onboarding/OnboardingPage"
import { useOperationalStatuses, useOrganization } from "@/hooks/useUnyxData"
import { clearAccessMode, getAccessMode, setAccessMode, type AccessMode } from "@/lib/accessMode"
import { BillingBanner, ModuleLockedPage } from "@/features/billing/PlanGate"
import { AnnouncementsBanner } from "@/features/platform/AnnouncementsBanner"
import { useEntitlements, useIsPlatformAdmin } from "@/hooks/useBilling"
import { isPathLocked } from "@/lib/entitlements"
import { isPathInSegment } from "@/lib/segmentFeatures"
import { SegmentUnavailablePage } from "@/features/billing/SegmentUnavailablePage"
import { canAccessUser } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { PRODUCT_NAME } from "@/lib/brand"

const navGroupFooter: Record<string, { label: string; badge?: string; description: string }> = {
  "Operação": {
    label: "Mapa ativo",
    badge: "Live",
    description: "Controle a ocupação dos postos em tempo real.",
  },
  Cadastros: {
    label: "Base administrativa",
    description: "Organize dados mestres para manter a operação consistente.",
  },
  Vendas: {
    label: "Frente de venda",
    description: "PDV, caixa, produtos e entregas conectados ao operacional.",
  },
  "Gestão": {
    label: "Retaguarda",
    description: "Financeiro, estoque, compras e comercial integrados ao PDV.",
  },
  "Relatórios": {
    label: "Inteligência",
    description: "Transforme dados operacionais em análises e auditoria.",
  },
  Mais: {
    label: "Recursos avançados",
    badge: "Novo",
    description: "Comunicação, treinamento, IA e engajamento da equipe.",
  },
}

function isPosModePath(pathname: string) {
  return pathname === "/app/pos/sell" || pathname.startsWith("/app/pos/sell/")
}

function UserAvatar({ name }: { name: string }) {
  const initials = name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase()
  return (
    <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[color:var(--primary)] text-[11px] font-semibold text-[color:var(--primary-foreground)] shadow-sm">
      {initials}
    </div>
  )
}

export function AppLayout() {
  const { profile, profileLoading, signOut } = useAuth()
  const { resolvedTheme, toggleTheme } = useTheme()
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  const { data: opStatuses } = useOperationalStatuses()
  const [accessMode, setAccessModeState] = useState<AccessMode | null>(() =>
    getAccessMode()
  )
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const isPlatformAdmin = Boolean(useIsPlatformAdmin().data)
  const entitlements = useEntitlements().data
  const isLocked = (path: string) => isPathLocked(entitlements, path)
  const segment = useOrganization().data?.segment ?? null
  const [paletteOpen, setPaletteOpen] = useState(false)
  const posNavVisible = useAppStore((state) => state.posNavVisible)
  const { favorites, toggle: toggleFavorite, isFavorite } = useNavFavorites(profile?.id)

  // Ctrl+K / Cmd+K abre a busca de telas.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setPaletteOpen((open) => !open)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const profileId = profile?.id
  useEffect(() => {
    if (profileId) recordRecentModule(profileId, location.pathname)
  }, [profileId, location.pathname])

  const criticalCount = (opStatuses ?? []).filter(
    (s) => s.current_status === "alerta_critico"
  ).length

  if (profileLoading) {
    return (
      <main className="min-h-screen bg-background p-6">
        <StateBlock type="loading" title="Carregando perfil" />
      </main>
    )
  }

  if (!profile) {
    return <OnboardingPage />
  }

  if (!accessMode) {
    return <Navigate to="/access" replace />
  }

  if (accessMode === "pos" && (!canAccessUser(profile, "pos_sell") || !isPathInSegment(segment, "/app/pos/sell"))) {
    return <Navigate to="/access" replace />
  }

  if (accessMode === "pos" && !isPosModePath(location.pathname)) {
    return <Navigate to="/app/pos/sell" replace />
  }

  const visibleNavGroups = (
    accessMode === "pos"
      ? navGroups
          .filter((group) => group.label === "Vendas")
          .map((group) => ({
            ...group,
            items: group.items.filter((item) => item.to === "/app/pos/sell"),
          }))
      : navGroups
  ).map((group) => ({ ...group, items: group.items.map((item) => segmentLabel(item, segment)) }))
  const accessModeLabel = accessMode === "pos" ? "Modo PDV" : "Sistema completo"

  const isItemActive = (to: string) =>
    to === "/app" ? location.pathname === "/app" : location.pathname === to || location.pathname.startsWith(`${to}/`)

  // Telas que o usuário vê; as de conta ficam fora da barra (menu do usuário e busca).
  const allItems = visibleNavGroups.flatMap((group) =>
    group.items
      .filter((item) => isNavItemVisible(item, profile, isPlatformAdmin, segment))
      .map((item) => ({ ...item, group: group.label }))
  )
  const barGroups = visibleNavGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.placement && isNavItemVisible(item, profile, isPlatformAdmin, segment)),
    }))
    .filter((group) => group.items.length > 0)
  const accountItems = allItems
    .filter((item) => item.placement === "account")
    .sort((a, b) => Number(b.to === "/app/profile") - Number(a.to === "/app/profile"))
  const currentItem =
    [...allItems].sort((a, b) => b.to.length - a.to.length).find((item) => isItemActive(item.to)) ?? null
  const favoriteItems = favorites
    .map((path) => allItems.find((item) => item.to === path))
    .filter((item): item is (typeof allItems)[number] => Boolean(item))
  const paletteItems: PaletteItem[] = allItems.map((item) => ({
    to: item.to,
    label: item.label,
    group: item.group,
    description: navItemDescription(item.to, segment),
    icon: item.icon,
    locked: isLocked(item.to),
  }))

  function handleChangeAccessMode() {
    clearAccessMode()
    setAccessModeState(null)
    setMobileOpen(false)
    navigate("/access", { replace: true })
  }

  // Equipe Ostrian: alterna entre a administração da plataforma e o app da própria empresa (para testar).
  const onPlatformArea = location.pathname === "/app/platform" || location.pathname.startsWith("/app/platform/")

  function goToPlatform() {
    if (accessMode !== "system") {
      setAccessMode("system")
      setAccessModeState("system")
    }
    navigate("/app/platform")
  }

  async function handleSignOut() {
    clearAccessMode()
    setAccessModeState(null)
    await signOut()
  }

  const themeLabel =
    resolvedTheme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"

  // No PDV o menu de módulos some para dar espaço; o botão "Módulos" do PDV mostra de novo.
  const hideTopNav = isPosModePath(location.pathname) && !posNavVisible

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* ── Top nav ──────────────────────────────────────────── */}
      <header
        hidden={hideTopNav}
        className="app-topbar sticky top-0 z-40 border-b border-[color:var(--border-soft)] bg-[color:var(--bg-surface)]/95 backdrop-blur supports-[backdrop-filter]:bg-[color:var(--bg-surface)]/85"
      >
        <div className="flex h-12 items-center gap-2 px-3">
          {/* Desktop nav groups */}
          <nav className="hidden flex-1 items-center gap-0.5 lg:flex">
            {barGroups.map((group) => {
              const visibleItems = group.items
              const isGroupActive = Boolean(currentItem && visibleItems.some((item) => item.to === currentItem.to))

              return (
                <DropdownMenu key={group.label}>
                  <DropdownMenuTrigger asChild>
                    <button
                      className={cn(
                        "flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium outline-none transition-colors",
                        isGroupActive
                          ? "bg-[color:var(--primary)] text-[color:var(--primary-foreground)] shadow-sm"
                          : "text-[color:var(--text-secondary)] hover:bg-[color:var(--bg-surface-soft)] hover:text-[color:var(--text-primary)]"
                      )}
                    >
                      {group.label}
                      {isGroupActive && currentItem ? (
                        <span className="max-w-40 truncate font-normal opacity-90">· {currentItem.label}</span>
                      ) : null}
                      <ChevronDown className="size-3 opacity-60" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="center"
                    sideOffset={12}
                    className="w-[min(92vw,39rem)] overflow-hidden rounded-[28px] border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)] p-0 shadow-[0_12px_30px_rgb(15_23_42/0.12)]"
                  >
                    <div className="grid gap-x-6 gap-y-1 p-6 sm:grid-cols-2">
                      {visibleItems.map((item) => {
                        const isActive = currentItem?.to === item.to
                        return (
                          <DropdownMenuItem
                            key={item.to}
                            onClick={() => void navigate(item.to)}
                            className={cn(
                              "flex cursor-pointer items-start gap-4 rounded-2xl p-3 text-left outline-none transition-colors",
                              isActive
                                ? "bg-[color-mix(in_srgb,var(--primary)_10%,var(--bg-surface))] text-[color:var(--text-primary)]"
                                : "text-[color:var(--text-secondary)] focus:bg-[color:var(--bg-surface-soft)] focus:text-[color:var(--text-primary)]"
                            )}
                            >
                            <span
                              className={cn(
                                "flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[color:var(--bg-surface-soft)] text-[color:var(--text-muted)]",
                                isActive &&
                                  "bg-[color-mix(in_srgb,var(--primary)_12%,var(--bg-surface))] text-[color:var(--text-primary)]"
                              )}
                            >
                              <item.icon className="size-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-2 text-sm font-semibold text-[color:var(--text-primary)]">
                                {item.label}
                                {isLocked(item.to) ? (
                                  <Lock className="size-3.5 text-[color:var(--text-muted)]" aria-label="Fora do plano" />
                                ) : null}
                                {item.to === "/app/alerts" && criticalCount > 0 ? (
                                  <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                                    {criticalCount > 99 ? "99+" : criticalCount}
                                  </span>
                                ) : null}
                              </span>
                              <span className="mt-1 block text-xs leading-5 text-[color:var(--text-muted)]">
                                {navItemDescription(item.to, segment)}
                              </span>
                            </span>
                          </DropdownMenuItem>
                        )
                      })}
                    </div>
                    {navGroupFooter[group.label] ? (
                      <div className="border-t border-[color:var(--border-soft)] bg-[color:var(--bg-surface-soft)] px-6 py-4">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[color:var(--text-primary)]">
                          {navGroupFooter[group.label].label}
                          {navGroupFooter[group.label].badge ? (
                            <span className="rounded-full bg-[color-mix(in_srgb,var(--primary)_12%,var(--bg-surface))] px-2 py-0.5 text-[10px] font-semibold text-[color:var(--text-primary)]">
                              {navGroupFooter[group.label].badge}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-xs leading-5 text-[color:var(--text-muted)]">
                          {navGroupFooter[group.label].description}
                        </p>
                      </div>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              )
            })}
          </nav>

          {/* Atalhos fixos e busca */}
          <div className="hidden items-center gap-1 lg:flex">
            {favoriteItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                title={item.label}
                className={({ isActive }) =>
                  cn(
                    "flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors",
                    isActive
                      ? "border-[color:var(--primary)] text-[color:var(--text-primary)]"
                      : "border-[color:var(--border-soft)] text-[color:var(--text-secondary)] hover:bg-[color:var(--bg-surface-soft)]"
                  )
                }
              >
                <item.icon className="size-3.5" />
                <span className="hidden max-w-28 truncate xl:inline">{item.label}</span>
              </NavLink>
            ))}
            {currentItem && currentItem.to !== "/app" ? (
              <button
                type="button"
                onClick={() => toggleFavorite(currentItem.to)}
                title={isFavorite(currentItem.to) ? "Desafixar esta tela" : "Fixar esta tela na barra"}
                aria-label={isFavorite(currentItem.to) ? "Desafixar esta tela" : "Fixar esta tela na barra"}
                className="inline-flex size-8 items-center justify-center rounded-full text-[color:var(--text-muted)] transition-colors hover:text-amber-500"
              >
                <Star className={cn("size-4", isFavorite(currentItem.to) && "fill-amber-400 text-amber-500")} />
              </button>
            ) : null}
          </div>

          {/* Right: BranchSelector + user + hamburger */}
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Buscar tela (Ctrl+K)"
              title="Buscar tela (Ctrl+K)"
              className="flex h-8 items-center gap-2 rounded-full border border-[color:var(--border-soft)] bg-[color:var(--bg-surface-soft)] px-2.5 text-xs text-[color:var(--text-muted)] transition-colors hover:text-[color:var(--text-primary)]"
            >
              <Search className="size-4" />
              <span className="hidden xl:inline">Buscar</span>
              <kbd className="hidden rounded border border-[color:var(--border-soft)] px-1 text-[10px] xl:inline">Ctrl K</kbd>
            </button>
            <div className="hidden sm:block">
              <BranchSelector />
            </div>

            <button
              type="button"
              aria-label="Aparência: cores e detalhes"
              title="Aparência: cores e detalhes"
              onClick={() => setAppearanceOpen(true)}
              className="inline-flex size-8 items-center justify-center rounded-full border border-[color:var(--border-soft)] bg-[color:var(--bg-surface-soft)] text-[color:var(--text-secondary)] outline-none transition-colors hover:bg-[color:var(--bg-muted)] hover:text-[color:var(--text-primary)] focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              <Palette className="size-4" />
            </button>

            <button
              type="button"
              aria-label={themeLabel}
              title={themeLabel}
              onClick={toggleTheme}
              className="inline-flex size-8 items-center justify-center rounded-full border border-[color:var(--border-soft)] bg-[color:var(--bg-surface-soft)] text-[color:var(--text-secondary)] outline-none transition-colors hover:bg-[color:var(--bg-muted)] hover:text-[color:var(--text-primary)] focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="size-4" />
              ) : (
                <Moon className="size-4" />
              )}
            </button>

            {/* User dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex h-9 items-center gap-2 rounded-full border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)] px-2 text-[color:var(--text-secondary)] outline-none transition-colors hover:bg-[color:var(--bg-surface-soft)] hover:text-[color:var(--text-primary)]">
                  <UserAvatar name={profile.name} />
                  <div className="hidden min-w-0 text-left lg:block">
                    <div className="max-w-28 truncate text-xs font-medium leading-tight text-[color:var(--text-primary)]">
                      {profile.name}
                    </div>
                    <div className="text-[10px] leading-tight text-[color:var(--text-muted)]">{roleLabel[profile.role]}</div>
                  </div>
                  <ChevronDown className="hidden size-3 opacity-60 lg:block" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="min-w-44 rounded-[20px] border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)] p-1 shadow-[0_12px_30px_rgb(15_23_42/0.12)]"
              >
                {accountItems.length > 0 ? (
                  <>
                    {accountItems.map((item) => (
                      <DropdownMenuItem
                        key={item.to}
                        onClick={() => void navigate(item.to)}
                        className="cursor-pointer gap-2 text-[color:var(--text-primary)] focus:bg-[color:var(--bg-surface-soft)] focus:text-[color:var(--text-primary)]"
                      >
                        <item.icon className="size-4" />
                        {item.label}
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator className="my-1 bg-[color:var(--border-soft)]" />
                  </>
                ) : null}
                <DropdownMenuLabel className="px-2 py-1.5 text-xs font-medium text-[color:var(--text-muted)]">
                  {accessModeLabel}
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={handleChangeAccessMode}
                  className="cursor-pointer gap-2 text-[color:var(--text-primary)] focus:bg-[color:var(--bg-surface-soft)] focus:text-[color:var(--text-primary)]"
                >
                  {accessMode === "pos" ? (
                    <Building2 className="size-4" />
                  ) : (
                    <ShoppingCart className="size-4" />
                  )}
                  Mudar acesso
                </DropdownMenuItem>
                <DropdownMenuSeparator className="my-1 bg-[color:var(--border-soft)]" />
                <DropdownMenuItem
                  onClick={() => void handleSignOut()}
                  className="cursor-pointer gap-2 text-[color:var(--text-primary)] focus:bg-[color:var(--bg-surface-soft)] focus:text-[color:var(--text-primary)]"
                >
                  <LogOut className="size-4" />
                  Sair
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Mobile hamburger */}
            <button
              className="rounded-full border border-[color:var(--border-soft)] bg-[color:var(--bg-surface-soft)] p-2 text-[color:var(--text-secondary)] transition-colors hover:bg-[color:var(--bg-muted)] hover:text-[color:var(--text-primary)] lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Abrir menu"
            >
              <Menu className="size-5" />
            </button>
          </div>
        </div>
      </header>

      {/* ── Mobile drawer ────────────────────────────────────── */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            className="absolute inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
            aria-label="Fechar menu"
          />
          <div className="absolute left-0 top-0 h-full w-72 overflow-y-auto bg-[color:var(--bg-surface)] text-[color:var(--text-primary)] shadow-[12px_0_30px_rgb(15_23_42/0.16)]">
            <div className="flex h-14 items-center justify-between px-4">
              <span className="text-sm font-semibold text-[color:var(--text-primary)]">{PRODUCT_NAME}</span>
              <button
                className="rounded-full border border-[color:var(--border-soft)] bg-[color:var(--bg-surface-soft)] p-1.5 text-[color:var(--text-secondary)] hover:text-[color:var(--text-primary)]"
                onClick={() => setMobileOpen(false)}
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="space-y-2 px-4 pb-3">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false)
                  setPaletteOpen(true)
                }}
                className="flex h-9 w-full items-center gap-2 rounded-lg border border-[color:var(--border-soft)] bg-[color:var(--bg-surface-soft)] px-3 text-sm text-[color:var(--text-muted)]"
              >
                <Search className="size-4" />
                Buscar tela
              </button>
              <BranchSelector />
            </div>

            <nav className="space-y-4 px-3 py-2">
              {visibleNavGroups.map((group) => {
                const visibleItems = group.items.filter((item) =>
                  isNavItemVisible(item, profile, isPlatformAdmin, segment)
                )
                if (visibleItems.length === 0) return null
                return (
                  <div key={group.label} className="space-y-0.5">
                    <div className="px-2 py-1.5 text-[0.65rem] font-semibold uppercase tracking-widest text-[color:var(--text-muted)]">
                      {group.label}
                    </div>
                    {visibleItems.map((item) => (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.to === "/app"}
                        onClick={() => setMobileOpen(false)}
                        className={({ isActive }) =>
                          cn(
                            "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                            isActive
                              ? "bg-[color-mix(in_srgb,var(--primary)_12%,var(--bg-surface))] text-[color:var(--text-primary)]"
                              : "text-[color:var(--text-secondary)] hover:bg-[color:var(--bg-surface-soft)] hover:text-[color:var(--text-primary)]"
                          )
                        }
                      >
                        <item.icon className="size-4 shrink-0" />
                        <span className="flex-1">{item.label}</span>
                        {isLocked(item.to) ? <Lock className="size-3.5 shrink-0" aria-label="Fora do plano" /> : null}
                        {item.to === "/app/alerts" && criticalCount > 0 ? (
                          <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                            {criticalCount > 99 ? "99+" : criticalCount}
                          </span>
                        ) : null}
                      </NavLink>
                    ))}
                  </div>
                )
              })}
            </nav>

            <div className="mt-2 border-t border-[color:var(--border-soft)] px-4 py-3">
              <div className="flex items-center gap-3">
                <UserAvatar name={profile.name} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-[color:var(--text-primary)]">{profile.name}</div>
                  <div className="truncate text-xs text-[color:var(--text-muted)]">{roleLabel[profile.role]}</div>
                </div>
                <button
                  onClick={() => void handleSignOut()}
                  aria-label="Sair"
                  className="rounded-md p-1.5 text-[color:var(--text-muted)] transition-colors hover:bg-[color:var(--bg-surface-soft)] hover:text-[color:var(--text-primary)]"
                >
                  <LogOut className="size-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={toggleTheme}
                className="mt-3 flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-[color:var(--text-secondary)] transition-colors hover:bg-[color:var(--bg-surface-soft)] hover:text-[color:var(--text-primary)]"
              >
                {resolvedTheme === "dark" ? (
                  <Sun className="size-4" />
                ) : (
                  <Moon className="size-4" />
                )}
                {themeLabel}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false)
                  setAppearanceOpen(true)
                }}
                className="mt-3 flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-[color:var(--text-secondary)] transition-colors hover:bg-[color:var(--bg-surface-soft)] hover:text-[color:var(--text-primary)]"
              >
                <Palette className="size-4" />
                Aparência
              </button>
              <button
                type="button"
                onClick={handleChangeAccessMode}
                className="mt-3 flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-[color:var(--text-secondary)] transition-colors hover:bg-[color:var(--bg-surface-soft)] hover:text-[color:var(--text-primary)]"
              >
                {accessMode === "pos" ? (
                  <Building2 className="size-4" />
                ) : (
                  <ShoppingCart className="size-4" />
                )}
                Mudar acesso
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        items={paletteItems}
        recent={readRecentModules(profile.id)}
        favorites={favorites}
        onToggleFavorite={toggleFavorite}
        onSelect={(path) => void navigate(path)}
      />

      {/* ── Content ──────────────────────────────────────────── */}
      {isPlatformAdmin ? (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 border-b px-4 py-1.5 text-xs",
            onPlatformArea
              ? "border-[color:var(--border-soft)] bg-[color:var(--bg-surface-soft)] text-[color:var(--text-secondary)]"
              : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          )}
        >
          <span className="flex items-center gap-2 font-medium">
            {onPlatformArea ? <ShieldCheck className="size-4" /> : <FlaskConical className="size-4" />}
            {onPlatformArea
              ? "Administração da plataforma"
              : "Modo teste: você está usando o app como cliente, com a sua empresa."}
          </span>
          {onPlatformArea ? (
            <button
              type="button"
              onClick={() => void navigate("/app")}
              className="rounded-full border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)] px-3 py-1 font-medium text-[color:var(--text-primary)] hover:bg-[color:var(--bg-muted)]"
            >
              Testar o app
            </button>
          ) : (
            <button
              type="button"
              onClick={goToPlatform}
              className="rounded-full border border-amber-400 bg-white px-3 py-1 font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-transparent dark:text-amber-100 dark:hover:bg-amber-500/20"
            >
              Voltar para a administração
            </button>
          )}
        </div>
      ) : null}
      <AnnouncementsBanner />
      <BillingBanner />
      <main className="app-content" style={hideTopNav ? ({ "--app-top-nav-height": "0px" } as CSSProperties) : undefined}>
        {!isPathInSegment(segment, location.pathname) ? (
          <SegmentUnavailablePage segment={segment} />
        ) : isLocked(location.pathname) ? (
          <ModuleLockedPage pathname={location.pathname} />
        ) : (
          <Outlet />
        )}
      </main>
      <AppearanceDialog open={appearanceOpen} onOpenChange={setAppearanceOpen} />
    </div>
  )
}

/** No restaurante, "Produtos" é o cardápio e o Dashboard é o Salão ao vivo; no Atacado/Varejo, o Painel da loja. */
function segmentLabel<T extends { to: string; label: string }>(item: T, segment: string | null): T {
  if (segment === "restaurant" && item.to === "/app/pos/products") return { ...item, label: "Cardápio" }
  if (segment === "restaurant" && item.to === "/app/dashboard") return { ...item, label: "Salão ao vivo" }
  if (segment === "retail_store" && item.to === "/app/dashboard") return { ...item, label: "Painel da loja" }
  return item
}
