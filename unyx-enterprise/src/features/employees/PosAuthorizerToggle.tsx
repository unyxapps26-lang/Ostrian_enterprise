// Atacado/Varejo e Supermercado: marca quem autoriza no PDV (preço abaixo da tabela, desconto acima de 10% e venda de
// mercadoria reservada) com a própria senha do PDV. Só proprietário, administrador ou gerente vê e muda;
// o banco confere o mesmo (pos_set_authorizer).
import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { useAuth } from "@/app/providers/auth-context"
import { useOrganization } from "@/hooks/useUnyxData"
import { listPosAuthorizers, setPosAuthorizer } from "@/services/unyxApi"

export function PosAuthorizerToggle({ employeeId, branchId }: { employeeId: string; branchId: string }) {
  const { profile } = useAuth()
  const segment = useOrganization().data?.segment ?? null
  const canManage = Boolean(profile && ["owner", "admin", "branch_manager"].includes(profile.role))
  const visible = (segment === "retail_store" || segment === "supermarket") && canManage
  const queryClient = useQueryClient()
  const authorizers = useQuery({
    queryKey: ["pos-authorizers", ""],
    queryFn: () => listPosAuthorizers(null),
    enabled: visible,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!visible) return null
  const checked = (authorizers.data ?? []).some((item) => item.employee_id === employeeId)

  async function toggle(next: boolean) {
    setBusy(true)
    setError(null)
    try {
      await setPosAuthorizer(employeeId, next)
      await queryClient.invalidateQueries({ queryKey: ["pos-authorizers"] })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-1 text-sm">
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={checked}
          disabled={busy || authorizers.isLoading}
          onChange={(event) => void toggle(event.target.checked)}
        />
        <span>
          <span className="font-medium">Autoriza preço e desconto no PDV</span>
          <span className="block text-xs text-muted-foreground">
            Com a senha do PDV dele, libera preço abaixo da tabela, desconto acima de 10% e venda de mercadoria
            reservada para pedido{branchId ? " nos caixas da filial dele" : ""}.
          </span>
        </span>
      </label>
      {error ? <p className="text-xs text-red-500">{error}</p> : null}
    </div>
  )
}
