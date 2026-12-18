import { Building2, ShieldCheck, ShoppingCart } from "lucide-react"
import { Navigate, useNavigate } from "react-router-dom"

import { useAuth } from "@/app/providers/auth-context"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useIsPlatformAdmin } from "@/hooks/useBilling"
import { setAccessMode } from "@/lib/accessMode"
import { useOrganization } from "@/hooks/useUnyxData"
import { isWaiterOnly } from "@/features/staff/staffAccess"
import { canAccessUser } from "@/lib/permissions"
import { isPathInSegment } from "@/lib/segmentFeatures"
import { PRODUCT_NAME } from "@/lib/brand"

export function AccessChoicePage() {
  const { profile, profileLoading } = useAuth()
  const navigate = useNavigate()
  const platformAdmin = useIsPlatformAdmin()
  const isPlatformAdmin = Boolean(platformAdmin.data)
  const segment = useOrganization().data?.segment ?? null

  if (profileLoading || platformAdmin.isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[color:var(--bg-app)] p-6">
        <div className="text-sm text-[color:var(--text-muted)]">Carregando perfil...</div>
      </main>
    )
  }

  if (!profile) return <Navigate to="/app" replace />

  const currentProfile = profile
  // Garçom (só Mesas) não escolhe sistema: vai direto para o salão.
  if (!isPlatformAdmin && isWaiterOnly(currentProfile)) {
    setAccessMode("system")
    return <Navigate to="/app/pos/tables" replace />
  }
  const canUsePos = canAccessUser(currentProfile, "pos_sell")
  // O PDV vale para supermercado, Atacado/Varejo e restaurante: fora deles o cartão nem aparece.
  const posInSegment = isPathInSegment(segment, "/app/pos/sell")

  function chooseSystem() {
    setAccessMode("system")
    navigate("/app", { replace: true })
  }

  function choosePlatform() {
    setAccessMode("system")
    navigate("/app/platform", { replace: true })
  }

  function choosePos() {
    setAccessMode("pos")
    navigate("/app/pos/sell", { replace: true })
  }

  return (
    <main className="min-h-screen bg-[color:var(--bg-app)] p-6">
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-4xl items-center">
        <div className="w-full space-y-6">
          <div>
            <div className="text-sm font-medium text-[color:var(--text-muted)]">
              {PRODUCT_NAME}
            </div>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[color:var(--text-primary)]">
              O que você vai fazer agora?
            </h1>
          </div>

          {isPlatformAdmin ? (
            <Card className="border-2 border-[color:var(--primary)] bg-[color:var(--bg-surface)]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="size-5" />
                  Administração da plataforma
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-[color:var(--text-muted)]">
                  Empresas clientes, pagamentos, testes grátis e módulos liberados.
                </p>
                <Button type="button" onClick={choosePlatform}>
                  Entrar na administração
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {isPlatformAdmin ? (
            <p className="text-sm font-medium text-[color:var(--text-muted)]">
              Ou teste o app como cliente, com a sua empresa:
            </p>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            <Card className="h-full border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)] transition-colors hover:border-[color:var(--border-strong)]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="size-5" />
                  Abrir sistema
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-[color:var(--text-muted)]">
                  Acessar painel completo, cadastros, relatórios, operação e PDV.
                </p>
                <Button type="button" onClick={chooseSystem}>
                  Entrar no sistema
                </Button>
              </CardContent>
            </Card>

            {posInSegment ? (
            <Card className="h-full border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)] transition-colors hover:border-[color:var(--border-strong)]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShoppingCart className="size-5" />
                  Somente PDV
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-[color:var(--text-muted)]">
                  Ir direto para vendas, caixa, produtos e histórico do POS.
                </p>
                <Button type="button" disabled={!canUsePos} onClick={choosePos}>
                  Abrir PDV
                </Button>
                {!canUsePos ? (
                  <div className="text-xs text-red-600">
                    Seu usuário não tem permissão para venda no PDV.
                  </div>
                ) : null}
              </CardContent>
            </Card>
            ) : null}
          </div>
        </div>
      </div>

    </main>
  )
}
