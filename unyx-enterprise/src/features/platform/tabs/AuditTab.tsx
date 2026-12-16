import { useMemo, useState } from "react"
import { Search } from "lucide-react"

import { StateBlock } from "@/components/shared/StateBlock"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { DataTable, SectionCard, cellClass, rowClass } from "@/features/erp/ui"
import { usePlatformAudit } from "@/hooks/usePlatform"
import { formatDateTimeBR } from "@/lib/format"

import { auditActionLabel, auditDetailText } from "../platformLabels"

export function AuditTab() {
  const audit = usePlatformAudit()
  const [action, setAction] = useState("")
  const [search, setSearch] = useState("")

  const entries = useMemo(() => audit.data ?? [], [audit.data])
  const actionOptions = useMemo(() => {
    const keys = [...new Set(entries.map((entry) => entry.action))]
    return [
      { value: "", label: "Todas as ações" },
      ...keys.map((key) => ({ value: key, label: auditActionLabel(key) })).sort((a, b) => a.label.localeCompare(b.label)),
    ]
  }, [entries])

  const list = useMemo(() => {
    const q = search.trim().toLowerCase()
    return entries.filter((entry) => {
      if (action && entry.action !== action) return false
      if (!q) return true
      return [entry.organization, entry.actor_email, auditActionLabel(entry.action), auditDetailText(entry)]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q)
    })
  }, [entries, action, search])

  return (
    <SectionCard
      title="Auditoria da equipe Ostrian"
      footer={`Ações feitas pela administração da plataforma (últimas 300). Exibindo ${list.length}.`}
      actions={
        <>
          <Select aria-label="Filtrar por ação" className="w-56" value={action} onValueChange={setAction} options={actionOptions} />
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="w-full pl-9 sm:w-64"
              placeholder="Empresa, pessoa, detalhe..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </>
      }
    >
      {audit.isLoading ? (
        <StateBlock type="loading" title="Carregando auditoria" />
      ) : audit.isError ? (
        <StateBlock type="error" title="Erro ao carregar" description={audit.error.message} />
      ) : list.length === 0 ? (
        <StateBlock title="Nada registrado" description="Nenhuma ação encontrada com esses filtros." />
      ) : (
        <DataTable head={["Quando", "Ação", "Empresa", "Detalhes", "Quem fez"]}>
          {list.map((entry, index) => (
            <tr key={`${entry.created_at}-${index}`} className={rowClass}>
              <td className={`${cellClass} whitespace-nowrap text-xs text-muted-foreground`}>{formatDateTimeBR(entry.created_at)}</td>
              <td className={`${cellClass} font-medium`}>{auditActionLabel(entry.action)}</td>
              <td className={cellClass}>{entry.organization ?? "—"}</td>
              <td className={`${cellClass} text-xs text-muted-foreground`}>{auditDetailText(entry) || "—"}</td>
              <td className={`${cellClass} text-xs`}>{entry.actor_email ?? "—"}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </SectionCard>
  )
}
