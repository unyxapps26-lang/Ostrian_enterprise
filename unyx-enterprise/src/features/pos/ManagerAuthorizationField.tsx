// Autorização no PDV.
// - Atacado/Varejo ("password"): o gerente marcado em Colaboradores escolhe o nome e digita a senha do PDV dele;
//   o banco devolve uma liberação de uso único que vai junto com a venda (e confere preço, desconto e reserva).
// - Outros segmentos ("name"): continua o nome do responsável, como antes.
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ShieldCheck } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { authorizeAtPos, listPosAuthorizers } from "@/services/unyxApi"

export type ManagerAuthorizationProps = {
  mode: "password" | "name"
  /** Nome do responsável (modo "name") ou a liberação recebida (modo "password"). */
  value: string
  onChange: (value: string) => void
  /** Quem autorizou (modo "password"). */
  authorizedBy: string
  onAuthorized: (token: string, name: string) => void
  sessionId: string | null
  branchId: string | null
  reason?: string
  dark?: boolean
  className?: string
}

export function ManagerAuthorizationField({
  mode,
  value,
  onChange,
  authorizedBy,
  onAuthorized,
  sessionId,
  branchId,
  reason,
  dark = false,
  className,
}: ManagerAuthorizationProps) {
  const [employeeId, setEmployeeId] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const authorizers = useQuery({
    queryKey: ["pos-authorizers", branchId ?? ""],
    queryFn: () => listPosAuthorizers(branchId),
    enabled: mode === "password" && Boolean(branchId),
    staleTime: 60_000,
  })

  const inputClass = dark ? "border-gray-700 bg-gray-800 text-white placeholder:text-gray-500" : undefined
  const muted = dark ? "text-gray-400" : "text-muted-foreground"

  if (mode === "name") {
    return (
      <label className={cn("block space-y-1 text-sm", className)}>
        <span className="font-medium">Autorização</span>
        <Input className={inputClass} value={value} onChange={(event) => onChange(event.target.value)} placeholder="Responsável" />
      </label>
    )
  }

  if (value && authorizedBy) {
    return (
      <div className={cn("flex items-center justify-between gap-2 text-sm", className)}>
        <span className="flex items-center gap-1.5 font-medium text-emerald-500">
          <ShieldCheck className="size-4" />
          Autorizado por {authorizedBy}
        </span>
        <button type="button" className={cn("text-xs hover:underline", muted)} onClick={() => onAuthorized("", "")}>
          Trocar
        </button>
      </div>
    )
  }

  const list = authorizers.data ?? []
  const chosen = employeeId || (list.length === 1 ? list[0].employee_id : "")

  async function authorize() {
    if (!sessionId) {
      setError("Abra o caixa antes de pedir a autorização.")
      return
    }
    if (!chosen) {
      setError("Escolha quem autoriza.")
      return
    }
    if (!password.trim()) {
      setError("Digite a senha do PDV do gerente.")
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await authorizeAtPos({ session_id: sessionId, employee_id: chosen, password, reason: reason ?? null })
      setPassword("")
      onAuthorized(result.token, result.name)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível autorizar.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={cn("space-y-1.5 text-sm", className)}>
      <span className="font-medium">Autorização do gerente</span>
      {authorizers.isLoading ? (
        <p className={cn("text-xs", muted)}>Carregando...</p>
      ) : list.length === 0 ? (
        <p className={cn("text-xs", muted)}>
          Ninguém desta filial autoriza ainda. Em Colaboradores, marque o gerente em "Autoriza preço e desconto no PDV".
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {list.length > 1 ? (
            <div className="min-w-36 flex-1">
              <Select
                tone={dark ? "dark" : "default"}
                value={chosen}
                onValueChange={setEmployeeId}
                placeholder="Quem autoriza"
                options={list.map((item) => ({ value: item.employee_id, label: item.employee_name }))}
              />
            </div>
          ) : (
            <span className={cn("self-center text-xs", muted)}>{list[0].employee_name}</span>
          )}
          <Input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            className={cn("h-8 w-28", inputClass)}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault()
                void authorize()
              }
            }}
            placeholder="Senha"
            aria-label="Senha do PDV do gerente"
          />
          <Button type="button" size="sm" onClick={() => void authorize()} disabled={busy}>
            {busy ? "Conferindo..." : "Autorizar"}
          </Button>
        </div>
      )}
      {error ? <p className="text-xs text-red-500">{error}</p> : null}
    </div>
  )
}
